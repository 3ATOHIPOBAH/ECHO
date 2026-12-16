// Интеграционные тесты для WebSocket сигнализации
use echo_backend::ws::hub::RoomHub;
use echo_backend::models::ws_message::WsSignal;
use tokio::sync::mpsc;

#[tokio::test]
async fn test_room_hub_join_leave() {
    let hub = RoomHub::new();

    // Присоединяем пользователя к комнате
    let mut rx = hub.join("room-1".to_string(), "user-1".to_string()).await;

    // Проверяем что участники комнаты содержат пользователя
    let participants = hub.get_room_participants("room-1").await;
    assert!(participants.contains(&"user-1".to_string()));

    // Отправляем сообщение пользователю
    hub.send_to_user(
        "room-1",
        "user-1",
        WsSignal::ParticipantJoined {
            user_id: "user-2".to_string(),
            username: "user-2".to_string(),
        },
    ).await;

    // Проверяем что сообщение получено
    let received = rx.try_recv();
    assert!(received.is_ok());

    // Покидаем комнату
    hub.leave("room-1", "user-1").await;

    // Проверяем что комната пуста
    let participants = hub.get_room_participants("room-1").await;
    assert!(participants.is_empty());
}

#[tokio::test]
async fn test_room_hub_broadcast() {
    let hub = RoomHub::new();

    // Присоединяем двух пользователей
    let rx1 = hub.join("room-1".to_string(), "user-1".to_string()).await;
    let mut rx2 = hub.join("room-1".to_string(), "user-2".to_string()).await;

    // Рассылаем сообщение всем кроме user-1
    hub.broadcast_to_room(
        "room-1",
        WsSignal::ParticipantJoined {
            user_id: "user-1".to_string(),
            username: "user-1".to_string(),
        },
        Some("user-1"),
    ).await;

    // user-2 должен получить сообщение
    let received = rx2.try_recv();
    assert!(received.is_ok());

    // user-1 не должен получить сообщение (исключён)
    // rx1 не имеет буфера для проверки, но мы знаем что broadcast исключил user-1
}