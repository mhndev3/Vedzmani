import pytest
from django.contrib.sessions.models import Session
from django.core.cache import cache
from django.test import Client

from apps.accounts.delivery import InMemoryDelivery
from apps.accounts.models import User

pytestmark = pytest.mark.django_db

PHONE = "09123456789"


def test_new_phone_creates_user_and_session(api):
    response = api.login(PHONE)
    assert response.json()["is_new_user"] is True
    assert User.objects.count() == 1
    cookie = response.cookies["sessionid"]
    assert cookie["httponly"] and cookie["samesite"] == "Lax"
    assert Session.objects.count() == 1  # server-side session in PostgreSQL


def test_existing_phone_authenticates_the_existing_user(api):
    existing = User.objects.create_user("+989123456789")
    response = api.login("0912 345 6789")
    body = response.json()
    assert body["is_new_user"] is False and body["user"]["id"] == existing.pk
    assert User.objects.count() == 1


def test_me_returns_current_user(api):
    api.login(PHONE)
    response = api.get("/api/auth/me/")
    assert response.status_code == 200
    assert response.json() == {"id": User.objects.get().pk, "phone": "+989123456789", "is_staff": False}


def test_me_rejects_unauthenticated_requests(api):
    response = api.get("/api/auth/me/")
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "not_authenticated"


def test_logout_invalidates_the_session_server_side(api):
    api.login(PHONE)
    old_session_id = api.client.cookies["sessionid"].value
    assert api.post("/api/auth/logout/").status_code == 204
    assert api.get("/api/auth/me/").status_code == 401
    assert not Session.objects.filter(session_key=old_session_id).exists()

    stolen = Client()  # a client replaying the old cookie must not be logged in
    stolen.cookies["sessionid"] = old_session_id
    assert stolen.get("/api/auth/me/").status_code == 401


def test_logout_is_idempotent_for_anonymous_users(api):
    assert api.post("/api/auth/logout/").status_code == 204


def test_session_key_is_rotated_on_login(api):
    session = api.client.session  # pre-existing anonymous session (fixation attempt)
    session["seed"] = 1
    session.save()
    api.client.cookies["sessionid"] = session.session_key
    api.login(PHONE)
    assert api.client.cookies["sessionid"].value != session.session_key


def test_remember_me_false_uses_browser_session_cookie(api):
    api.login(PHONE)
    assert api.client.session.get_expire_at_browser_close() is True


def test_remember_me_true_sets_fixed_lifetime(api, settings):
    api.login(PHONE, remember_me=True)
    session = api.client.session
    assert session.get_expire_at_browser_close() is False
    assert abs(session.get_expiry_age() - settings.AUTH_REMEMBER_ME_SECONDS) < 5


def test_staff_password_login_survives_browser_restart(api, settings):
    User.objects.create_user(PHONE, password="Secure-Vedzmani-2026!", is_staff=True)
    response = api.post(
        "/api/auth/password/login/",
        {"phone": PHONE, "password": "Secure-Vedzmani-2026!"},
    )
    assert response.status_code == 200
    session = api.client.session
    assert session.get_expire_at_browser_close() is False
    assert abs(session.get_expiry_age() - settings.AUTH_REMEMBER_ME_SECONDS) < 5
    assert int(response.cookies["sessionid"]["max-age"]) == settings.AUTH_REMEMBER_ME_SECONDS


def test_inactive_user_cannot_authenticate(api):
    User.objects.create_user("+989123456789", is_active=False)
    api.request_otp(PHONE)
    response = api.verify(api.last_code())
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "account_disabled"
    assert api.get("/api/auth/me/").status_code == 401


def test_customer_password_login_creates_session_without_sms(api):
    user = User.objects.create_user(PHONE, password="Secure-Vedzmani-2026!")
    response = api.post("/api/auth/password/login/", {"phone": PHONE, "password": "Secure-Vedzmani-2026!"})
    assert response.status_code == 200
    assert response.json()["user"]["id"] == user.pk
    assert response.json()["is_staff"] is False
    assert api.get("/api/auth/me/").status_code == 200
    assert api.client.session.get_expire_at_browser_close() is True
    assert not InMemoryDelivery.outbox


def test_password_login_rejects_wrong_password(api):
    User.objects.create_user(PHONE, password="Secure-Vedzmani-2026!")
    response = api.post("/api/auth/password/login/", {"phone": PHONE, "password": "wrong-password"})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "invalid_credentials"


def test_customer_can_set_password_only_after_otp_verification(api):
    api.login(PHONE)
    response = api.post("/api/auth/password/set/", {"password": "Secure-Vedzmani-2026!"})
    assert response.status_code == 200
    user = User.objects.get()
    assert user.has_usable_password()
    second_set = api.post("/api/auth/password/set/", {"password": "Another-Secure-Password-2026!"})
    assert second_set.status_code == 403
    api.post("/api/auth/logout/")
    sent_before_password_login = len(InMemoryDelivery.outbox)
    cache.clear()
    login_response = api.post("/api/auth/password/login/", {"phone": PHONE, "password": "Secure-Vedzmani-2026!"})
    assert login_response.status_code == 200
    assert api.get("/api/auth/me/").status_code == 200
    assert len(InMemoryDelivery.outbox) == sent_before_password_login




def test_password_accepts_exactly_six_characters(api):
    api.login(PHONE)
    assert api.post("/api/auth/password/set/", {"password": "12345"}).status_code == 400
    accepted = api.post("/api/auth/password/set/", {"password": "123456"})
    assert accepted.status_code == 200


def test_password_has_no_application_defined_maximum(api):
    api.login(PHONE)
    long_password = "A" * 200
    created = api.post("/api/auth/password/set/", {"password": long_password})
    assert created.status_code == 200
    api.post("/api/auth/logout/")
    signed_in = api.post("/api/auth/password/login/", {"phone": PHONE, "password": long_password})
    assert signed_in.status_code == 200
    assert api.get("/api/auth/me/").status_code == 200

def test_password_setup_requires_otp_authenticated_session(api):
    user = User.objects.create_user(PHONE)
    api.client.force_login(user)
    response = api.post("/api/auth/password/set/", {"password": "Secure-Vedzmani-2026!"})
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "otp_verification_required"


def test_password_login_is_rate_limited(api):
    User.objects.create_user(PHONE, password="Secure-Vedzmani-2026!")
    for _ in range(10):
        response = api.post("/api/auth/password/login/", {"phone": PHONE, "password": "wrong-password"})
        assert response.status_code == 400
    limited = api.post("/api/auth/password/login/", {"phone": PHONE, "password": "wrong-password"})
    assert limited.status_code == 429
    assert limited.json()["error"]["code"] == "rate_limited"



def test_password_login_does_not_allow_password_change_without_reset_otp(api):
    user = User.objects.create_user(PHONE, password="Secure-Vedzmani-2026!")
    response = api.post("/api/auth/password/login/", {"phone": PHONE, "password": "Secure-Vedzmani-2026!"})
    assert response.status_code == 200
    assert api.get("/api/auth/me/").status_code == 200
    denied = api.post("/api/auth/password/set/", {"password": "Another-Secure-Password-2026!"})
    assert denied.status_code == 403
    assert denied.json()["error"]["code"] == "otp_verification_required"
    assert user.check_password("Secure-Vedzmani-2026!")
    assert not InMemoryDelivery.outbox


def test_signup_request_for_existing_phone_does_not_send_or_authenticate(api):
    user = User.objects.create_user(PHONE)
    response = api.post("/api/auth/otp/request/", {"phone": PHONE, "purpose": "signup"})
    assert response.status_code == 202
    assert not api.client.session.get("_auth_user_id")
    assert not InMemoryDelivery.outbox
