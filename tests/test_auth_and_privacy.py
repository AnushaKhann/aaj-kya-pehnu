from fastapi.testclient import TestClient

from app.config import settings
from app.main import app
from conftest import sign_up, upload


def test_login_is_required():
    assert TestClient(app).get("/items").status_code == 401


def test_invite_code(monkeypatch):
    monkeypatch.setattr(settings, "invite_code", "letmein")
    body = {"name": "A", "email": "a@example.com", "password": "password123"}
    client = TestClient(app)
    assert client.post("/auth/register", json=body).status_code == 403
    assert client.post("/auth/register", json={**body, "invite": "letmein"}).status_code == 201


def test_repeated_wrong_passwords_lock_the_email():
    sign_up()
    body = {"email": "a@example.com", "password": "wrong-password"}
    codes = [TestClient(app).post("/auth/login", json=body).status_code for _ in range(6)]
    assert codes == [401] * 5 + [429]


def test_users_cannot_touch_each_others_clothes(fake_ai):
    owner, other = sign_up(), sign_up("b@example.com")
    item_id = upload(owner).json()["id"]
    name = owner.get("/items").json()[0]["image_path"].split("/")[-1]

    assert other.get("/items").json() == []
    assert other.get(f"/images/{name}").status_code == 404
    assert other.patch(f"/items/{item_id}", json={"name": "mine"}).status_code == 404
    assert other.delete(f"/items/{item_id}").status_code == 404
    assert owner.get(f"/images/{name}").status_code == 200


def test_new_password_logs_out_other_devices():
    laptop = sign_up()
    phone = TestClient(app)
    phone.post("/auth/login", json={"email": "a@example.com", "password": "password123"})
    reply = laptop.post("/account/password", json={
        "password": "password123", "new_password": "password456"})
    assert reply.status_code == 200
    assert phone.get("/items").status_code == 401
    assert laptop.get("/items").status_code == 200


def test_delete_account_removes_everything(fake_ai):
    client = sign_up()
    upload(client)
    assert client.post("/account/delete", json={"password": "nope"}).status_code == 403
    assert client.post("/account/delete", json={"password": "password123"}).status_code == 200
    assert client.get("/items").status_code == 401
    assert sign_up().get("/items").json() == []  # same email, clean slate
