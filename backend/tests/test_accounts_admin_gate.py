"""Storefront staff password login must create a privileged session without sending an OTP."""

import pytest
from django.test import Client

from apps.accounts.authentication import OTP_SESSION_FLAG
from apps.accounts.delivery import InMemoryDelivery
from apps.accounts.models import User
from tests.conftest import ADMIN_PASSWORD, client_for, new_phone

pytestmark = pytest.mark.django_db

ADMIN_PAGES = ["/admin/", "/admin/accounts/user/"]


def is_admin_login_redirect(response):
    return response.status_code == 302 and "/admin/login/" in response["Location"]


def mark_otp_session(api, phone):
    user = User.objects.get(phone=phone)
    api.client.force_login(user)
    session = api.client.session
    session[OTP_SESSION_FLAG] = True
    session.save()


def admin_password_login(client, phone, password):
    client.get("/admin/login/")  # sets the csrftoken cookie
    token = client.cookies["csrftoken"].value
    return client.post(
        "/admin/login/",
        {"username": phone, "password": password, "next": "/admin/"},
        HTTP_X_CSRFTOKEN=token,
    )


@pytest.fixture
def superuser_phone(superuser):
    return superuser.phone


# ------------------------------------------------------------------ bypass --
@pytest.mark.parametrize("page", ADMIN_PAGES)
def test_otp_session_of_a_superuser_does_not_open_the_admin(api, superuser_phone, page):
    mark_otp_session(api, superuser_phone)
    assert api.get("/api/auth/me/").json()["is_staff"] is True  # the customer API still works for staff
    assert is_admin_login_redirect(api.get(page))


@pytest.mark.parametrize("page", ADMIN_PAGES)
def test_otp_session_of_staff_without_a_password_does_not_open_the_admin(api, make_staff, page):
    staff = make_staff("accounts.view_user")
    assert not staff.has_usable_password()
    mark_otp_session(api, staff.phone)
    assert is_admin_login_redirect(api.get(page))


def test_otp_session_of_a_customer_still_cannot_open_the_admin(api):
    api.login("09129990001")
    assert is_admin_login_redirect(api.get("/admin/"))


def test_admin_post_with_an_otp_session_is_refused_not_executed(api, superuser_phone):
    target = User.objects.create_user(new_phone())
    mark_otp_session(api, superuser_phone)
    api.get("/api/auth/csrf/")
    token = api.client.cookies["csrftoken"].value
    response = api.client.post(
        f"/admin/accounts/user/{target.pk}/delete/", {"post": "yes"}, HTTP_X_CSRFTOKEN=token
    )
    assert is_admin_login_redirect(response)
    assert User.objects.filter(pk=target.pk).exists()


# ------------------------------------------------------- password login ok --
@pytest.mark.parametrize("page", ADMIN_PAGES)
def test_password_login_opens_the_admin(superuser_phone, page):
    client = Client(enforce_csrf_checks=True)
    response = admin_password_login(client, superuser_phone, ADMIN_PASSWORD)
    assert response.status_code == 302 and response["Location"] == "/admin/"
    assert client.get(page).status_code == 200


def test_password_login_after_an_otp_login_lifts_the_gate(api, superuser_phone):
    mark_otp_session(api, superuser_phone)
    assert is_admin_login_redirect(api.get("/admin/"))
    response = admin_password_login(api.client, superuser_phone, ADMIN_PASSWORD)
    assert response.status_code == 302 and response["Location"] == "/admin/"
    assert api.get("/admin/").status_code == 200
    assert api.get("/api/auth/me/").status_code == 200  # same session still serves the customer API


def test_wrong_password_does_not_lift_the_gate(api, superuser_phone):
    mark_otp_session(api, superuser_phone)
    response = admin_password_login(api.client, superuser_phone, "definitely-wrong")
    assert response.status_code == 200  # the login form is shown again with an error
    assert is_admin_login_redirect(api.get("/admin/"))


def test_staff_password_login_through_storefront_creates_session_without_otp(api, superuser_phone):
    response = api.post("/api/auth/password/login/", {"phone": superuser_phone, "password": ADMIN_PASSWORD})
    assert response.status_code == 200
    assert response.json()["is_staff"] is True
    assert response.json()["user"]["phone"] == superuser_phone
    assert api.get("/api/auth/me/").json()["is_staff"] is True
    assert api.get("/admin/").status_code == 200
    assert not api.client.session.get(OTP_SESSION_FLAG)
    assert not InMemoryDelivery.outbox


def test_staff_phone_only_discovery_requests_password_without_otp(api, superuser_phone):
    response = api.post("/api/auth/password/login/", {"phone": superuser_phone})
    assert response.status_code == 200
    assert response.json() == {"requires_password": True, "requires_otp": False}
    assert api.get("/api/auth/me/").status_code == 401
    assert not InMemoryDelivery.outbox


def test_new_phone_only_discovery_selects_signup_otp(api):
    phone = new_phone()
    response = api.post("/api/auth/password/login/", {"phone": phone})
    assert response.status_code == 200
    assert response.json() == {
        "requires_password": False, "requires_otp": True, "otp_purpose": "signup"
    }
    assert api.get("/api/auth/me/").status_code == 401
    assert not InMemoryDelivery.outbox


def test_existing_customer_with_password_is_sent_to_password_login(api):
    phone = new_phone()
    User.objects.create_user(phone, password="Secure-Vedzmani-2026!")
    response = api.post("/api/auth/password/login/", {"phone": phone})
    assert response.status_code == 200
    assert response.json() == {"requires_password": True, "requires_otp": False}
    assert api.get("/api/auth/me/").status_code == 401
    assert not InMemoryDelivery.outbox


def test_existing_customer_without_password_gets_password_reset_otp(api):
    phone = new_phone()
    User.objects.create_user(phone)
    response = api.post("/api/auth/password/login/", {"phone": phone})
    assert response.status_code == 200
    assert response.json() == {
        "requires_password": False, "requires_otp": True, "otp_purpose": "password_reset"
    }
    assert api.get("/api/auth/me/").status_code == 401
    assert not InMemoryDelivery.outbox


# ------------------------------------------------------ nothing else moves --
def test_logout_closes_the_admin(api, superuser_phone):
    admin_password_login(api.client, superuser_phone, ADMIN_PASSWORD)
    assert api.post("/api/auth/logout/").status_code == 204
    assert is_admin_login_redirect(api.get("/admin/"))


def test_sessions_created_without_the_otp_flow_are_unaffected(superuser, make_staff):
    """The admin test-suite (and the e2e helper) create sessions with force_login: they carry no OTP marker."""
    assert client_for(superuser).get("/admin/").status_code == 200
    staff = make_staff("accounts.view_user")
    assert client_for(staff).get("/admin/accounts/user/").status_code == 200
