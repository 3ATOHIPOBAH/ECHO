use crate::error::AppError;
use crate::models::moderation::{ModerationRequest, ModerationActionType};
use crate::repository::{moderation_repo, participant_repo, audit_repo};
use sqlx::SqlitePool;

pub async fn kick_participant(
    db: &SqlitePool,
    room_id: &str,
    actor_id: &str,
    req: &ModerationRequest,
) -> Result<(), AppError> {
    // Проверяем роль актёра
    let actor_role = participant_repo::get_user_role(db, room_id, actor_id).await?
        .ok_or(AppError::Forbidden)?;

    if actor_role != "owner" && actor_role != "moderator" {
        return Err(AppError::Forbidden);
    }

    // Нельзя кикнуть владельца
    let target_role = participant_repo::get_user_role(db, room_id, &req.target_user_id).await?
        .ok_or(AppError::NotFound)?;

    if target_role == "owner" {
        return Err(AppError::Forbidden);
    }

    // Кикаем участника
    participant_repo::remove_participant(db, room_id, &req.target_user_id).await?;

    // Записываем в модерацию
    moderation_repo::create_action(
        db,
        room_id,
        actor_id,
        &req.target_user_id,
        ModerationActionType::Kick.to_string().as_str(),
        req.reason.as_deref(),
    ).await?;

    // Аудит лог
    audit_repo::create(
        db,
        Some(actor_id),
        "kick",
        "participant",
        Some(&req.target_user_id),
        req.reason.as_deref(),
        None,
    ).await?;

    Ok(())
}

pub async fn mute_participant(
    db: &SqlitePool,
    room_id: &str,
    actor_id: &str,
    target_user_id: &str,
    muted: bool,
) -> Result<(), AppError> {
    // Проверяем роль актёра
    let actor_role = participant_repo::get_user_role(db, room_id, actor_id).await?
        .ok_or(AppError::Forbidden)?;

    if actor_role != "owner" && actor_role != "moderator" {
        return Err(AppError::Forbidden);
    }

    // Мутим/размучиваем
    moderation_repo::set_user_muted(db, room_id, target_user_id, muted).await?;

    // Записываем в модерацию
    let action_type = if muted {
        ModerationActionType::Mute
    } else {
        ModerationActionType::Unmute
    };

    moderation_repo::create_action(
        db,
        room_id,
        actor_id,
        target_user_id,
        action_type.to_string().as_str(),
        None,
    ).await?;

    Ok(())
}

pub async fn ban_participant(
    db: &SqlitePool,
    room_id: &str,
    actor_id: &str,
    req: &ModerationRequest,
) -> Result<(), AppError> {
    // Проверяем роль актёра
    let actor_role = participant_repo::get_user_role(db, room_id, actor_id).await?
        .ok_or(AppError::Forbidden)?;

    if actor_role != "owner" && actor_role != "moderator" {
        return Err(AppError::Forbidden);
    }

    // Бан
    moderation_repo::set_user_banned(db, room_id, &req.target_user_id, true).await?;

    // Удаляем из комнаты
    participant_repo::remove_participant(db, room_id, &req.target_user_id).await?;

    // Записываем в модерацию
    moderation_repo::create_action(
        db,
        room_id,
        actor_id,
        &req.target_user_id,
        ModerationActionType::Ban.to_string().as_str(),
        req.reason.as_deref(),
    ).await?;

    Ok(())
}

// Вспомогательное преобразование enum в строку
impl ModerationActionType {
    fn to_string(&self) -> &'static str {
        match self {
            ModerationActionType::Kick => "kick",
            ModerationActionType::Ban => "ban",
            ModerationActionType::Mute => "mute",
            ModerationActionType::Unmute => "unmute",
            ModerationActionType::Promote => "promote",
            ModerationActionType::Demote => "demote",
        }
    }
}