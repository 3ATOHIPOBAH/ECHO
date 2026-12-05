use validator::Validate;

pub fn validate_email(email: &str) -> bool {
    email.contains('@') && email.split('@').count() == 2
}

pub fn validate_username(username: &str) -> bool {
    !username.is_empty() && username.len() >= 3 && username.len() <= 32
}

pub fn validate_password(password: &str) -> bool {
    password.len() >= 8
}