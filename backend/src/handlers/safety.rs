use crate::{error::AppError, middleware::AuthUser, state::AppState};
use axum::{
    extract::{Path, State},
    http::StatusCode,
    Json,
};
use serde::Deserialize;
use serde_json::{json, Value};
use sqlx::SqlitePool;
use std::sync::Arc;

pub(super) async fn allowed(db: &SqlitePool, a: &str, b: &str) -> Result<(), AppError> {
    let denied:bool=sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM blocks WHERE (owner=?1 AND target=?2) OR (owner=?2 AND target=?1))").bind(a).bind(b).fetch_one(db).await?;
    if denied {
        return Err(AppError::Forbidden);
    }
    Ok(())
}
pub async fn blocks(State(s): State<Arc<AppState>>, u: AuthUser) -> Result<Json<Value>, AppError> {
    let rows:Vec<(String,String)>=sqlx::query_as("SELECT target,username FROM blocks JOIN users ON id=target WHERE owner=? ORDER BY username").bind(u.id).fetch_all(&s.db).await?;
    Ok(Json(json!(rows)))
}
pub async fn block(
    State(s): State<Arc<AppState>>,
    u: AuthUser,
    Path(id): Path<String>,
) -> Result<StatusCode, AppError> {
    if id == u.id {
        return Err(AppError::Forbidden);
    }
    let mut tx = s.db.begin().await?;
    sqlx::query("INSERT OR IGNORE INTO blocks SELECT ?,id FROM users WHERE id=?")
        .bind(&u.id)
        .bind(&id)
        .execute(&mut *tx)
        .await?;
    sqlx::query("DELETE FROM friendships WHERE user_low=min(?1,?2) AND user_high=max(?1,?2)")
        .bind(&u.id)
        .bind(&id)
        .execute(&mut *tx)
        .await?;
    sqlx::query("DELETE FROM channel_invitations WHERE room_id IN (SELECT id FROM rooms WHERE (owner_id=?1 AND channel_invitations.user_id=?2) OR (owner_id=?2 AND channel_invitations.user_id=?1))").bind(u.id).bind(id).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}
pub async fn unblock(
    State(s): State<Arc<AppState>>,
    u: AuthUser,
    Path(id): Path<String>,
) -> Result<StatusCode, AppError> {
    sqlx::query("DELETE FROM blocks WHERE owner=? AND target=?")
        .bind(u.id)
        .bind(id)
        .execute(&s.db)
        .await?;
    Ok(StatusCode::NO_CONTENT)
}
#[derive(Deserialize)]
pub struct Report {
    target: String,
    reason: String,
    room: Option<String>,
    message: Option<i64>,
}
pub async fn report(
    State(s): State<Arc<AppState>>,
    u: AuthUser,
    Json(r): Json<Report>,
) -> Result<StatusCode, AppError> {
    let reason = r.reason.trim();
    if !(3..=500).contains(&reason.chars().count()) || r.target == u.id {
        return Err(AppError::Validation(
            "Укажите причину от 3 до 500 символов".into(),
        ));
    }
    let (scope, mid, excerpt) = match (r.room, r.message) {
        (Some(room), Some(mid)) => {
            let key = super::social::scope(&s.db, &room, &u.id).await?;
            let (m, f) = super::social::tables(&key);
            let text:String=sqlx::query_scalar(&format!("SELECT substr(body,1,1000)||coalesce(' · '||a.name,'') FROM {m} m LEFT JOIN {f} a ON a.message_id=m.id WHERE m.id=? AND room_id=? AND user_id=? AND deleted=0")).bind(mid).bind(&key).bind(&r.target).fetch_optional(&s.db).await?.ok_or(AppError::NotFound)?;
            (key, mid, Some(text))
        }
        (None, None) => (String::new(), 0, None),
        _ => return Err(AppError::Forbidden),
    };
    let result=sqlx::query("INSERT OR IGNORE INTO reports(actor,target,scope,message_id,excerpt,reason) SELECT ?1,id,?3,?4,?5,?6 FROM users WHERE id=?2 AND (SELECT count(*) FROM reports WHERE actor=?1 AND created_at>datetime('now','-1 hour'))<20").bind(u.id).bind(r.target).bind(scope).bind(mid).bind(excerpt).bind(reason).execute(&s.db).await?;
    if result.rows_affected() == 0 {
        return Err(AppError::Validation(
            "Жалоба уже отправлена, превышен лимит или пользователь недоступен".into(),
        ));
    }
    Ok(StatusCode::NO_CONTENT)
}
#[derive(Deserialize)]
pub struct Delete {
    password: String,
}
pub async fn erase(
    State(s): State<Arc<AppState>>,
    u: AuthUser,
    Json(input): Json<Delete>,
) -> Result<StatusCode, AppError> {
    let user = crate::repository::user_repo::get_by_id(&s.db, &u.id)
        .await?
        .ok_or(AppError::Unauthorized)?;
    if !crate::auth::password::verify_password(&input.password, &user.password_hash)? {
        return Err(AppError::Validation("Неверный пароль".into()));
    }
    let mut tx = s.db.begin().await?;
    let owned: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM rooms WHERE owner_id=? AND is_active=1 AND is_permanent=1)",
    )
    .bind(&u.id)
    .fetch_one(&mut *tx)
    .await?;
    if owned {
        return Err(AppError::Validation(
            "Сначала удалите свои постоянные каналы или передайте их через администратора".into(),
        ));
    }
    for statement in [
 "DELETE FROM discovery_badges WHERE user_id=?1",
 "DELETE FROM moderation_actions WHERE actor_id=?1 OR target_user_id=?1",
 "DELETE FROM chat_reactions WHERE (scope,message_id) IN (SELECT room_id,id FROM direct_messages WHERE recipient=?1 OR user_id=?1 UNION ALL SELECT room_id,id FROM room_messages WHERE user_id=?1 UNION ALL SELECT m.room_id,m.id FROM room_messages m JOIN rooms r ON r.id=m.room_id WHERE r.owner_id=?1)",
 "UPDATE reports SET excerpt=NULL WHERE target=?1",
 "DELETE FROM users WHERE id=?1"
 ]{sqlx::query(statement).bind(&u.id).execute(&mut *tx).await?;}
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}
