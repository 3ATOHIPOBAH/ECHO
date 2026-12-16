"""Local Postfix transport. Only message fields travel through stdin."""
import html
import json
import smtplib
import sys
from email.message import EmailMessage
from email.policy import SMTP

address, subject, body, code = json.load(sys.stdin)
msg = EmailMessage(policy=SMTP)
msg["From"] = "ECHO <noreply@3cho.ru>"
msg["To"] = address
msg["Subject"] = subject
msg.set_content(f"{body} {code}\n\nECHO · https://3cho.ru")
msg.add_alternative(f"""
<div style="background:#101322;padding:28px;font:16px Arial;color:#edf0ff">
<div style="max-width:480px;margin:auto;background:#20233c;border-radius:20px;padding:26px">
<b style="color:#b4a1ff;letter-spacing:4px">ECHO</b>
<h2>{html.escape(subject)}</h2><p>{html.escape(body)}</p>
<div style="font-size:32px;letter-spacing:6px;color:#c5bbff">{code}</div>
<p style="color:#b7bfd7;font-size:13px">Поддержка · support@3cho.ru</p>
</div></div>""", subtype="html")
with smtplib.SMTP("127.0.0.1", 25, timeout=5) as smtp:
    smtp.send_message(msg, from_addr="noreply@3cho.ru", to_addrs=[address])
