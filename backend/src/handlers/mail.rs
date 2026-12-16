use crate::{auth::password, error::AppError, middleware::AuthUser, state::AppState};
use axum::{extract::State, Json};
use hmac::{Hmac, Mac};
use rand::Rng;
use serde::Deserialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{process::Stdio, sync::Arc, time::Duration};
use tokio::{io::AsyncWriteExt, process::Command};

type Reply = Result<Json<Value>, AppError>;
fn enabled() -> bool {
    std::env::var("ECHO_MAIL").as_deref() == Ok("1")
}
fn invalid() -> AppError {
    AppError::Validation("Неверный или просроченный код. Запросите новый через минуту.".into())
}
fn unavailable() -> AppError {
    AppError::Validation("Почта временно недоступна".into())
}
fn address_ok(s: &str) -> bool {
    s.is_ascii()
        && s.len() <= 254
        && validator::validate_email(s)
        && !s.starts_with('-')
        && !s.contains(['\r', '\n'])
}
async fn deliver(to: &str, title: &str, text: &str, code: &str) -> Result<(), AppError> {
    if !address_ok(to) {
        return Err(unavailable());
    }
    let mut child = Command::new("/usr/bin/python3")
        .args(["-I", "-c", include_str!("send_mail.py")])
        .env_clear()
        .stdin(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .spawn()
        .map_err(|_| unavailable())?;
    let data = serde_json::to_vec(&(to, title, text, code))?;
    child
        .stdin
        .take()
        .ok_or_else(unavailable)?
        .write_all(&data)
        .await
        .map_err(|_| unavailable())?;
    let result = tokio::time::timeout(Duration::from_secs(8), child.wait())
        .await
        .map_err(|_| unavailable())?
        .map_err(|_| unavailable())?;
    if !result.success() {
        return Err(unavailable());
    }
    Ok(())
}
fn mac(s: &AppState, id: &str, purpose: &str, code: &str) -> Hmac<Sha256> {
    let mut h = Hmac::<Sha256>::new_from_slice(s.config.jwt_secret.as_bytes()).expect("hmac");
    h.update(format!("echo-mail:{id}:{purpose}:{code}").as_bytes());
    h
}
async fn issue(s: &AppState, id: &str, email: &str, purpose: &str) -> Result<(), AppError> {
    let code = format!("{:06}", rand::rngs::OsRng.gen_range(0..1_000_000));
    let digest = mac(s, id, purpose, &code).finalize().into_bytes().to_vec();
    let mut tx = s.db.begin().await?;
    let updated = sqlx::query(
        "INSERT INTO email_codes(user_id,purpose,digest,issued) VALUES(?,?,?,unixepoch())
 ON CONFLICT(user_id,purpose) DO UPDATE SET digest=excluded.digest,issued=excluded.issued,attempts=0
 WHERE issued<=unixepoch()-60",
    )
    .bind(id)
    .bind(purpose)
    .bind(&digest)
    .execute(&mut *tx)
    .await?;
    let limit = || AppError::Validation("Слишком много запросов. Попробуйте позже.".into());
    if updated.rows_affected() == 0 {
        return Err(limit());
    }
    let allowed=sqlx::query("INSERT INTO email_limits VALUES(?,unixepoch()/3600,1)
 ON CONFLICT(user_id) DO UPDATE SET sent=CASE WHEN bucket=excluded.bucket THEN sent+1 ELSE 1 END,bucket=excluded.bucket
 WHERE bucket<>excluded.bucket OR sent<6").bind(id).execute(&mut *tx).await?;
    if allowed.rows_affected() == 0 {
        return Err(limit());
    }
    tx.commit().await?;
    let title = if purpose == "reset" {
        "Восстановление пароля"
    } else {
        "Подтверждение почты"
    };
    if let Err(e)=deliver(email,title,"Код действует 10 минут. Никому его не сообщайте. Если вы не запрашивали код, проигнорируйте письмо.",&code).await{
 sqlx::query("DELETE FROM email_codes WHERE user_id=? AND purpose=? AND digest=?").bind(id).bind(purpose).bind(digest).execute(&s.db).await?;
 return Err(e)
 }
    Ok(())
}
async fn consume(
    s: &AppState,
    id: &str,
    purpose: &str,
    code: &str,
    new_password: Option<String>,
) -> Result<(), AppError> {
    if !enabled() || code.len() != 6 || !code.bytes().all(|c| c.is_ascii_digit()) {
        return Err(invalid());
    }
    let mut tx = s.db.begin().await?;
    let digest:Vec<u8>=sqlx::query_scalar("UPDATE email_codes SET attempts=attempts+1 WHERE user_id=? AND purpose=? AND attempts<5 AND issued>unixepoch()-600 RETURNING digest")
 .bind(id).bind(purpose).fetch_optional(&mut *tx).await?.ok_or_else(invalid)?;
    if mac(s, id, purpose, code).verify_slice(&digest).is_err() {
        tx.commit().await?;
        return Err(invalid());
    }
    if let Some(pw) = new_password {
        let hash = tokio::task::spawn_blocking(move || password::hash_password(&pw))
            .await
            .map_err(|_| unavailable())??;
        sqlx::query("UPDATE users SET password_hash=?,updated_at=datetime('now') WHERE id=? AND is_active=1").bind(hash).bind(id).execute(&mut *tx).await?;
        sqlx::query(
            "UPDATE sessions SET revoked_at=datetime('now') WHERE user_id=? AND revoked_at IS NULL",
        )
        .bind(id)
        .execute(&mut *tx)
        .await?;
        sqlx::query("DELETE FROM email_devices WHERE user_id=?")
            .bind(id)
            .execute(&mut *tx)
            .await?;
    }
    sqlx::query("UPDATE users SET is_verified=1 WHERE id=?")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    sqlx::query("DELETE FROM email_codes WHERE user_id=? AND (purpose=? OR ?='reset')")
        .bind(id)
        .bind(purpose)
        .bind(purpose)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(())
}

#[derive(Deserialize)]
pub struct Email {
    email: String,
}
#[derive(Deserialize)]
pub struct Reset {
    email: String,
    code: String,
    password: String,
}
#[derive(Deserialize)]
pub struct Verify {
    code: Option<String>,
}
async fn lookup(s: &AppState, email: &str) -> Result<Option<String>, AppError> {
    if !address_ok(email) {
        return Ok(None);
    }
    Ok(
        sqlx::query_scalar("SELECT id FROM users WHERE email=? AND is_active=1")
            .bind(email)
            .fetch_optional(&s.db)
            .await?,
    )
}
pub async fn reset_code(State(s): State<Arc<AppState>>, Json(req): Json<Email>) -> Reply {
    if !enabled() {
        return Err(unavailable());
    }
    tokio::spawn(async move {
        if let Ok(Some(id)) = lookup(&s, &req.email).await {
            if issue(&s, &id, &req.email, "reset").await.is_err() {
                tracing::warn!("Mail reset request suppressed or failed")
            }
        }
    });
    Ok(Json(json!({"ok":true})))
}
pub async fn reset_password(State(s): State<Arc<AppState>>, Json(req): Json<Reset>) -> Reply {
    if !crate::utils::validation::validate_password(&req.password) || req.password.len() > 1024 {
        return Err(AppError::Validation(
            "Проверьте длину пароля (от 8 символов)".into(),
        ));
    }
    let id = lookup(&s, &req.email).await?.ok_or_else(invalid)?;
    consume(&s, &id, "reset", &req.code, Some(req.password)).await?;
    Ok(Json(json!({"ok":true})))
}
pub async fn status(State(s): State<Arc<AppState>>, user: AuthUser) -> Reply {
    let verified: bool = sqlx::query_scalar("SELECT is_verified FROM users WHERE id=?")
        .bind(user.id)
        .fetch_one(&s.db)
        .await?;
    Ok(Json(
        json!({"email":user.email,"verified":verified,"enabled":enabled()}),
    ))
}
pub async fn verify(
    State(s): State<Arc<AppState>>,
    user: AuthUser,
    Json(req): Json<Verify>,
) -> Reply {
    if !enabled() {
        return Err(unavailable());
    }
    if let Some(code) = req.code {
        consume(&s, &user.id, "verify", &code, None).await?
    } else {
        issue(&s, &user.id, &user.email, "verify").await?
    }
    Ok(Json(json!({"ok":true})))
}
pub fn login_notice(s: Arc<AppState>, id: String, device: String) {
    if !enabled() {
        return;
    }
    tokio::spawn(async move {
        let fingerprint = format!("{:x}", Sha256::digest(device));
        if notify_if_new(&s, &id, &fingerprint).await.is_err() {
            tracing::warn!("Device notice failed");
        }
    });
}

async fn notify_if_new(s: &AppState, id: &str, fingerprint: &str) -> Result<(), AppError> {
    let mut tx = s.db.begin().await?;
    sqlx::query("DELETE FROM email_devices WHERE user_id=? AND seen<unixepoch()-7776000")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    let email: Option<String> = sqlx::query_scalar(
        "SELECT email FROM users WHERE id=? AND is_verified=1
         AND NOT EXISTS(SELECT 1 FROM email_devices WHERE user_id=? AND fingerprint=?)
         AND (SELECT count(*) FROM email_devices WHERE user_id=? AND seen>unixepoch()-3600)<10",
    )
    .bind(id)
    .bind(id)
    .bind(fingerprint)
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?;
    sqlx::query(
        "INSERT INTO email_devices VALUES(?,?,unixepoch())
                 ON CONFLICT(user_id,fingerprint) DO UPDATE SET seen=excluded.seen",
    )
    .bind(id)
    .bind(fingerprint)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    if let Some(to) = email {
        let when = chrono::Utc::now().format("%d.%m.%Y %H:%M");
        let text = format!("Вход с нового устройства или браузера {when} UTC. Если это не вы, смените пароль на 3cho.ru.");
        deliver(&to, "Новый вход в ECHO", &text, "").await?;
    }
    Ok(())
}
