use crate::error::AppError;
use crate::models::room::{Room, CreateRoomRequest};
use crate::repository::room_repo;
use crate::repository::participant_repo;
use sqlx::SqlitePool;

pub async fn create_room(
    db: &SqlitePool,
    req: &CreateRoomRequest,
    owner_id: &str,
) -> Result<Room, AppError> {
    let max_participants = req.max_participants.unwrap_or(20);

    // Валидация лимита участников (10-20)
    if !(10..=20).contains(&max_participants) {
        return Err(AppError::Validation(
            "max_participants must be between 10 and 20".to_string(),
        ));
    }

    room_repo::create(db, req, owner_id).await
}

pub async fn join_room(
    db: &SqlitePool,
    room_id: &str,
    user_id: &str,
) -> Result<Room, AppError> {
    // Проверяем что комната существует и активна
    let room = room_repo::get_by_id(db, room_id).await?
        .ok_or(AppError::RoomNotFound)?;

    // Проверяем что пользователь не забанен
    if crate::repository::moderation_repo::is_user_banned(db, room_id, user_id).await? {
        return Err(AppError::UserBanned);
    }

    // Проверяем что пользователь уже не в комнате
    if participant_repo::is_user_in_room(db, room_id, user_id).await? {
        // Уже в комнате, возвращаем комнату
        return Ok(room);
    }

    // Проверяем лимит участников
    let count = room_repo::get_participant_count(db, room_id).await?;
    if count >= room.max_participants {
        return Err(AppError::RoomFull);
    }

    // Добавляем участника
    participant_repo::add_participant(db, room_id, user_id, "member").await?;

    Ok(room)
}

pub async fn leave_room(
    db: &SqlitePool,
    room_id: &str,
    user_id: &str,
) -> Result<(), AppError> {
    participant_repo::remove_participant(db, room_id, user_id).await
}

pub async fn delete_room(
    db: &SqlitePool,
    room_id: &str,
    owner_id: &str,
) -> Result<(), AppError> {
    room_repo::delete(db, room_id, owner_id).await
}

pub async fn list_rooms(db: &SqlitePool, viewer: &str) -> Result<Vec<Room>, AppError> {
    room_repo::list_rooms(db, viewer).await
}

pub async fn get_room(db: &SqlitePool, room_id: &str) -> Result<Room, AppError> {
    room_repo::get_by_id(db, room_id).await?
        .ok_or(AppError::RoomNotFound)
}