# Login

## Application Overview

Vikunja 2.8.0 login page (/login). Seed file: tests/seed.spec.ts. Tests start logged out (test.use storageState empty) and register their own user through the API (`register` fixture). Page object: LoginPage. Notes: live UI matched LoginPage (labels "Username Or Email Address", "Password", checkbox "Stay logged in", button "Login", a single role=alert reading "Wrong username or password."). Both paths were verified live; the landing page after a valid login was verified 2026-12-04: the URL is exactly `/`, the user menu button is named after the username, and the h1 greeting contains the username.

## Test Scenarios

### 1. Login @ui

**Seed:** `tests/seed.spec.ts`

#### 1.1. Log in with valid credentials

**File:** `tests/ui/login/login-success.spec.ts`

**Steps:**

1. [API seed] Register a fresh user with the `register` fixture (random password from buildUserCredentials()).
2. [UI] LoginPage.goto(), then LoginPage.login(username, password).
3. [UI] Wait for the app to load after login. - expect: The URL is exactly `/` and the user menu button (`getByRole('button', { name: username, exact: true })`) is visible; the Login heading is gone.

#### 1.2. Reject a wrong password

**File:** `tests/ui/login/login-wrong-password.spec.ts`

**Steps:**

1. [API seed] Register a fresh user with the `register` fixture.
2. [UI] LoginPage.goto(), then LoginPage.login(username, 'not-the-password').
3. [UI] Read LoginPage.error (the role=alert in main). - expect: The alert shows exactly 'Wrong username or password.', the URL stays /login and the Login heading is still visible.
