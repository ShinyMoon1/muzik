from __future__ import annotations

import logging
import smtplib
from email.message import EmailMessage
from urllib.parse import quote

from app.config import Settings

logger = logging.getLogger(__name__)


def _send(settings: Settings, to: str, subject: str, body: str) -> bool:
    if not settings.smtp_configured:
        # Dev fallback: the link is visible in uvicorn logs, so registration
        # and password reset work on a local Docker stand without a mail server.
        logger.info("email preview to=%s subject=%s\n%s", to, subject, body)
        return False

    message = EmailMessage()
    message["From"] = settings.smtp_from
    message["To"] = to
    message["Subject"] = subject
    message.set_content(body)

    try:
        if settings.smtp_ssl:
            with smtplib.SMTP_SSL(
                settings.smtp_host, settings.smtp_port, timeout=settings.smtp_timeout
            ) as smtp:
                if settings.smtp_username:
                    smtp.login(settings.smtp_username, settings.smtp_password)
                smtp.send_message(message)
        else:
            with smtplib.SMTP(
                settings.smtp_host, settings.smtp_port, timeout=settings.smtp_timeout
            ) as smtp:
                smtp.ehlo()
                if settings.smtp_starttls:
                    smtp.starttls()
                    smtp.ehlo()
                if settings.smtp_username:
                    smtp.login(settings.smtp_username, settings.smtp_password)
                smtp.send_message(message)
    except (OSError, smtplib.SMTPException):
        logger.exception("could not send email to=%s subject=%s", to, subject)
        return False
    return True


def send_mail(settings: Settings, to: str, subject: str, body: str) -> bool:
    return _send(settings, to, subject, body)


def send_verification(settings: Settings, to: str, token: str, *, changing: bool = False) -> bool:
    link = f"{settings.email_base_url}/verify-email?token={quote(token)}"
    if changing:
        subject = "muzik: подтвердите новый email"
        body = (
            "Вы запросили смену email в muzik.\n\n"
            f"Подтвердите новый адрес: {link}\n\n"
            "Ссылка действует 24 часа. Если вы не запрашивали смену, просто "
            "проигнорируйте письмо.\n"
        )
    else:
        subject = "muzik: подтвердите регистрацию"
        body = (
            "Добро пожаловать в muzik!\n\n"
            f"Подтвердите email: {link}\n\n"
            "Ссылка действует 24 часа. После подтверждения вы сможете войти.\n"
        )
    return _send(settings, to, subject, body)


def send_password_reset(settings: Settings, to: str, token: str) -> bool:
    link = f"{settings.email_base_url}/reset-password?token={quote(token)}"
    body = (
        "Вы запросили сброс пароля в muzik.\n\n"
        f"Задайте новый пароль: {link}\n\n"
        "Ссылка действует 1 час и может быть использована один раз. Если вы не "
        "запрашивали сброс, ничего не делайте — пароль останется прежним.\n"
    )
    return _send(settings, to, "muzik: сброс пароля", body)


def send_email_changed(settings: Settings, to: str) -> bool:
    body = (
        "Email в muzik изменён.\n\n"
        "Если это были вы, ничего делать не нужно. Если нет — смените пароль и "
        "свяжитесь с администратором сервера.\n"
    )
    return _send(settings, to, "muzik: email изменён", body)
