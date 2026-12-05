//! ECHO Signal Server - Rust backend for voice messenger
//! Handles rooms, authentication, moderation, and WebRTC signaling

pub mod config;
pub mod error;
pub mod state;
pub mod db;
pub mod models;
pub mod auth;
pub mod handlers;
pub mod ws;
pub mod services;
pub mod repository;
pub mod middleware;
pub mod utils;