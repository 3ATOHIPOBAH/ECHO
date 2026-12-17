use super::channel::require_member;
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

pub(super) async fn scope(db: &SqlitePool, room: &str, user: &str) -> Result<String, AppError> {
    if let Some(peer) = room.strip_prefix("dm:") {
        let (lo, hi) = if peer < user {
            (peer, user)
        } else {
            (user, peer)
        };
        let ok:bool=sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM friendships f JOIN users u ON u.id=? WHERE u.is_active=1 AND f.accepted=1 AND f.user_low=? AND f.user_high=?)")
            .bind(peer).bind(lo).bind(hi).fetch_one(db).await?;
        if !ok {
            return Err(AppError::Forbidden);
        }
        return Ok(format!("dm:{lo}:{hi}"));
    }
    require_member(db, room, user).await?;
    Ok(room.into())
}

pub(super) fn tables(scope: &str) -> (&'static str, &'static str) {
    if scope.starts_with("dm:") {
        ("direct_messages", "direct_attachments")
    } else {
        ("room_messages", "room_attachments")
    }
}
#[derive(Deserialize)]
pub struct Action {
    action: String,
    note: Option<String>,
    #[serde(default)]
    value: String,
}
pub async fn change(
    State(s): State<Arc<AppState>>,
    u: AuthUser,
    Path((room, id)): Path<(String, i64)>,
    Json(a): Json<Action>,
) -> Result<StatusCode, AppError> {
    let key = scope(&s.db, &room, &u.id).await?;
    let (m, f) = tables(&key);
    let mut tx = s.db.begin().await?;
    let (owner, ai): (String, bool) = sqlx::query_as(&format!(
        "SELECT user_id,(ai_reply IS NOT NULL OR poll IS NOT NULL) FROM {m} WHERE room_id=? AND id=? AND deleted=0"
    ))
    .bind(&key)
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(AppError::NotFound)?;
    match a.action.as_str() {
        "pin" | "unpin" => {
            if !key.starts_with("dm:") && !admin(&u.id) {
                let allowed: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM rooms WHERE id=? AND owner_id=?)")
                    .bind(&key).bind(&u.id).fetch_one(&mut *tx).await?;
                if !allowed { return Err(AppError::Forbidden); }
            }
            let changed = sqlx::query(&format!("UPDATE {m} SET pinned=?1 WHERE room_id=?2 AND id=?3 AND deleted=0
                AND (?1=0 OR pinned=1 OR (SELECT count(*) FROM {m} WHERE room_id=?2 AND pinned=1 AND deleted=0)<20)"))
                .bind(a.action=="pin").bind(&key).bind(id).execute(&mut *tx).await?;
            if changed.rows_affected()==0 {return Err(AppError::Validation("Можно закрепить до 20 сообщений".into()));}
        }
        "vote" => {
            let choice:i64=a.value.parse().map_err(|_|AppError::Forbidden)?;
            let result=sqlx::query(&format!("INSERT INTO poll_votes(scope,message_id,voter,choice)
                SELECT room_id,id,?1,?2 FROM {m} WHERE room_id=?3 AND id=?4 AND deleted=0 AND ?2>=0 AND ?2<json_array_length(poll)
                ON CONFLICT(scope,message_id,voter) DO UPDATE SET choice=excluded.choice"))
                .bind(&u.id).bind(choice).bind(&key).bind(id).execute(&mut *tx).await?;
            if result.rows_affected()==0 {return Err(AppError::Forbidden)}
        }
        "react" if ["👍", "❤️", "😂", "🔥", "😮", "😢"].contains(&a.value.as_str()) =>
        {
            let deleted=sqlx::query("DELETE FROM chat_reactions WHERE scope=? AND message_id=? AND user_id=? AND emoji=?").bind(&key).bind(id).bind(&u.id).bind(&a.value).execute(&mut *tx).await?;
            if deleted.rows_affected() == 0 {
                sqlx::query("INSERT INTO chat_reactions VALUES (?,?,?,?)")
                    .bind(&key)
                    .bind(id)
                    .bind(&u.id)
                    .bind(a.value)
                    .execute(&mut *tx)
                    .await?;
            }
        }
        "edit" if owner == u.id && !ai => {
            let body = a.value.trim();
            if !(1..=2000).contains(&body.chars().count()) {
                return Err(AppError::Validation("Введите от 1 до 2000 символов".into()));
            }
            sqlx::query(&format!("UPDATE {m} SET body=?,edited=1 WHERE id=?"))
                .bind(body)
                .bind(id)
                .execute(&mut *tx)
                .await?;
            if m == "room_messages" {
                sqlx::query("DELETE FROM channel_mentions WHERE message_id=?")
                    .bind(id)
                    .execute(&mut *tx)
                    .await?;
                let members:Vec<(String,String,bool)>=sqlx::query_as("SELECT u.id,u.username, EXISTS(SELECT 1 FROM room_messages orig JOIN room_messages msg ON msg.reply_to=orig.id WHERE msg.id=? AND orig.user_id=u.id) FROM users u JOIN participants p ON p.user_id=u.id WHERE p.room_id=? AND p.is_banned=0 AND u.is_active=1 AND u.id!=?")
 .bind(id).bind(&key).bind(&u.id).fetch_all(&mut *tx).await?;
                for (uid, name, reply) in members {
                    if reply || super::channel::mentions(body, &name) {
                        sqlx::query("INSERT OR IGNORE INTO channel_mentions VALUES (?,?)")
                            .bind(id)
                            .bind(uid)
                            .execute(&mut *tx)
                            .await?;
                    }
                }
            }
        }
        "delete" if owner == u.id => {
            sqlx::query("DELETE FROM poll_votes WHERE scope=? AND message_id=?").bind(&key).bind(id).execute(&mut *tx).await?;
            sqlx::query(&format!(
                "UPDATE {m} SET body=' ',poll=NULL,deleted=1,ai_reply=NULL,reply_to=NULL WHERE id=?"
            ))
            .bind(id)
            .execute(&mut *tx)
            .await?;
            sqlx::query(&format!("DELETE FROM {f} WHERE message_id=?"))
                .bind(id)
                .execute(&mut *tx)
                .await?;
            sqlx::query("DELETE FROM chat_reactions WHERE scope=? AND message_id=?")
                .bind(&key)
                .bind(id)
                .execute(&mut *tx)
                .await?;
            if m == "room_messages" {
                sqlx::query("DELETE FROM channel_mentions WHERE message_id=?")
                    .bind(id)
                    .execute(&mut *tx)
                    .await?;
            }
        }
        _ => return Err(AppError::Forbidden),
    }
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
pub struct Pulse {
    typing: bool,
    seen: Option<i64>,
}
pub async fn pulse(
    State(s): State<Arc<AppState>>,
    u: AuthUser,
    Path(room): Path<String>,
    Json(a): Json<Pulse>,
) -> Result<Json<Vec<String>>, AppError> {
    let key = scope(&s.db, &room, &u.id).await?;
    if a.typing {
        sqlx::query("INSERT INTO chat_typing VALUES (?,?,unixepoch()+5) ON CONFLICT(scope,user_id) DO UPDATE SET expires=excluded.expires").bind(&key).bind(&u.id).execute(&s.db).await?;
    }
    if let Some(last) = a.seen.filter(|_| key.starts_with("dm:")) {
        sqlx::query("UPDATE direct_messages SET seen=1 WHERE room_id=? AND recipient=? AND seen=0 AND id<=?").bind(&key).bind(&u.id).bind(last).execute(&s.db).await?;
    }
    let names=sqlx::query_scalar("SELECT username FROM chat_typing t JOIN users u ON u.id=t.user_id WHERE scope=? AND t.user_id!=?2 AND NOT EXISTS(SELECT 1 FROM blocks WHERE owner=?2 AND target=t.user_id) AND expires>unixepoch() AND u.presence!='invisible' AND u.is_active=1 LIMIT 3").bind(key).bind(u.id).fetch_all(&s.db).await?;
    Ok(Json(names))
}

pub(super) fn admin(id: &str) -> bool {
    std::env::var("ECHO_ADMIN_IDS")
        .unwrap_or_default()
        .split(',')
        .any(|v| !id.is_empty() && v.trim() == id)
}
#[derive(Deserialize)]
pub struct Status {
    custom_status: Option<String>,
    presence: Option<String>,
}
pub async fn status(
    State(s): State<Arc<AppState>>,
    u: AuthUser,
    Json(a): Json<Status>,
) -> Result<Json<Value>, AppError> {
    sqlx::query("UPDATE sessions SET last_active=unixepoch() WHERE id=? AND (last_active IS NULL OR last_active<unixepoch()-30)").bind(&u.sid).execute(&s.db).await?;
    if a.presence
        .as_deref()
        .is_some_and(|p| !matches!(p, "online" | "away" | "dnd" | "invisible"))
    {
        return Err(AppError::Validation("Неизвестный статус".into()));
    }
    sqlx::query("UPDATE users SET presence=coalesce(?,presence), heartbeat=unixepoch() WHERE id=? AND (? IS NOT NULL OR heartbeat<unixepoch()-14)").bind(&a.presence).bind(&u.id).bind(&a.presence).execute(&s.db).await?;
    if let Some(text) = a.custom_status {
        let text = text.trim();
        if text.chars().count()>80 || text.chars().any(char::is_control) {
            return Err(AppError::Validation("Статус до 80 символов в одну строку".into()));
        }
        sqlx::query("UPDATE users SET custom_status=? WHERE id=?").bind(text).bind(&u.id).execute(&s.db).await?;
    }
    let (presence,custom_status,online_count): (String,String,i64) = sqlx::query_as(
        "SELECT presence,custom_status,(SELECT count(*) FROM users WHERE is_active=1
         AND presence!='invisible' AND heartbeat>unixepoch()-45) FROM users WHERE id=?")
        .bind(&u.id)
        .fetch_one(&s.db)
        .await?;
    let unread:Vec<(String,String,i64)>=sqlx::query_as("SELECT m.user_id,p.username,count(*) FROM direct_messages m JOIN users p ON p.id=m.user_id JOIN friendships f ON f.user_low=min(m.user_id,m.recipient) AND f.user_high=max(m.user_id,m.recipient) WHERE m.recipient=? AND seen=0 AND deleted=0 AND f.accepted=1 AND p.is_active=1 GROUP BY m.user_id,p.username").bind(&u.id).fetch_all(&s.db).await?;
    Ok(Json(
        json!({"id":u.id,"admin":admin(&u.id),"presence":presence,"online_count":online_count,"custom_status":custom_status,"unread":unread}),
    ))
}
pub async fn overview(
    State(s): State<Arc<AppState>>,
    u: AuthUser,
) -> Result<Json<Value>, AppError> {
    if !admin(&u.id) {
        return Err(AppError::Forbidden);
    }
    let users: Vec<(String, String, bool)> =
        sqlx::query_as("SELECT id,username,is_active FROM users ORDER BY username")
            .fetch_all(&s.db)
            .await?;
    let rooms: Vec<(String, String, bool, bool, bool)> = sqlx::query_as(
        "SELECT id,name,is_public,code_enabled,code='XECHOX' FROM rooms WHERE is_active=1 AND is_permanent=1 ORDER BY name",
    )
    .fetch_all(&s.db)
    .await?;
    let reports:Vec<(i64,String,String,String,Option<String>,String,String)>=sqlx::query_as("SELECT r.id,coalesce(a.username,'Удалён'),coalesce(t.username,'Удалён'),reason,excerpt,r.created_at,r.target FROM reports r LEFT JOIN users a ON a.id=r.actor LEFT JOIN users t ON t.id=r.target WHERE decision IS NULL ORDER BY r.id LIMIT 100").fetch_all(&s.db).await?;
    let events:Vec<(String,String,String,String,Option<String>)>=sqlx::query_as("SELECT e.created_at,coalesce(a.username,e.actor),action,coalesce(t.username,r.name,e.target),note FROM admin_events e LEFT JOIN users a ON a.id=e.actor LEFT JOIN users t ON t.id=e.target LEFT JOIN rooms r ON r.id=e.target ORDER BY e.rowid DESC LIMIT 100").fetch_all(&s.db).await?;
    Ok(Json(json!({"users":users,"rooms":rooms,"reports":reports,"events":events})))
}
pub async fn manage(
    State(s): State<Arc<AppState>>,
    u: AuthUser,
    Json(a): Json<Action>,
) -> Result<StatusCode, AppError> {
    if !admin(&u.id) {
        return Err(AppError::Forbidden);
    }
    let mut tx = s.db.begin().await?;
    if a.note.as_ref().is_some_and(|v|v.chars().count()>500){return Err(AppError::Validation("До 500 символов".into()))}
    let q=match a.action.as_str(){
 "resolve"|"dismiss"=>sqlx::query("UPDATE reports SET decision=?,reviewer=?,reviewed_at=CURRENT_TIMESTAMP WHERE id=? AND decision IS NULL").bind(&a.action).bind(&u.id).bind(&a.value),
 "block"|"unblock" if !admin(&a.value)=>sqlx::query("UPDATE users SET is_active=? WHERE id=?").bind(a.action=="unblock").bind(&a.value),
 "hide"=>sqlx::query("UPDATE rooms SET is_public=0 WHERE id=? AND is_active=1 AND is_permanent=1 AND code!='XECHOX'").bind(&a.value),
 "lock"|"unlock"=>sqlx::query("UPDATE rooms SET code_enabled=? WHERE id=? AND is_active=1 AND is_permanent=1 AND code!='XECHOX'").bind(a.action=="unlock").bind(&a.value),
 _=>return Err(AppError::Forbidden)};
    if q.execute(&mut *tx).await?.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }
    sqlx::query("INSERT INTO admin_events(actor,action,target,note) VALUES (?,?,?,?)")
        .bind(u.id)
        .bind(a.action)
        .bind(a.value).bind(a.note)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}
