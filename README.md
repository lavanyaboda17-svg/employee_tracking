# Employee Tracker (Flask + PostgreSQL)

Two websites in one project: an **Employee** site and an **Admin** site. The backend is Python Flask, the database is PostgreSQL.

```
web/
├── frontend/          the pages you see (HTML, CSS, JavaScript)
│   ├── employee.html  employee site (sign-in + app)
│   ├── admin.html     admin site (sign-in + app)
│   ├── css/styles.css
│   └── js/            data.js (talks to the backend), charts.js, employee.js, admin.js
└── backend/           the server
    ├── app.py         all the API routes (login, attendance, leave, tasks...)
    ├── db.py          small helper to run SQL
    ├── schema.sql     the database tables
    ├── setup_db.py    creates the tables + demo data
    ├── requirements.txt
    └── .env           your private settings (you create this, step 3)
```

## Run it (Windows, first time)

Open **PowerShell** in the `backend` folder (File Explorer → open `backend` → click the address bar → type `powershell` → Enter).

### 1. Install the Python packages
```
pip install -r requirements.txt
```

### 2. Create an empty database
PostgreSQL is already installed. Create a database called `employee_tracker`:
```
& "C:\Program Files\PostgreSQL\18\bin\createdb.exe" -U postgres employee_tracker
```
It asks for the password you chose when installing PostgreSQL.
(Or use pgAdmin: right-click *Databases* → *Create* → *Database* → name `employee_tracker`.)

### 3. Tell the app how to connect
```
copy .env.example .env
notepad .env
```
Replace `YOUR_PASSWORD` with your PostgreSQL password. Change `SECRET_KEY` to any long random text. Save.

### 4. Create the tables and demo data (only once)
```
python setup_db.py
```
You should see "Demo data added." and the demo logins. (`python setup_db.py --reset` wipes everything and starts again.)

### 5. Start the server
```
python app.py
```
Leave this window open. Then open in your browser:

| Site | Address | Demo login |
|---|---|---|
| Employee | http://localhost:5000/employee.html | `priya.sharma@company.com` / `emp123` |
| Admin | http://localhost:5000/admin.html | `admin@company.com` / `admin123` |

Every demo employee uses the password `emp123` (e.g. `rahul.verma@company.com`). New employees added by the admin get the password `welcome123`; they can change it under *My profile*.

> Do not double-click the HTML files. They must be opened through `http://localhost:5000` so they can reach the backend.

## How it works (short version)
1. The browser opens a page and calls `GET /api/bootstrap`. The server checks the login cookie and returns the data that person is allowed to see.
2. When you click something (clock in, approve leave...) the page sends a request such as `POST /api/clock/in`. The server checks who you are, changes the database, and the page reloads the data.
3. Passwords are stored as hashes, never as plain text. Employees can only change their own data; admin-only routes return "403" for employees.

## Database tables
`employees`, `users` (logins), `attendance` (one row per person per day), `leaves`, `tasks`, `announcements`. See `backend/schema.sql`.

## Before real use
- Set a strong `SECRET_KEY` in `.env`.
- Run behind HTTPS with a production server (e.g. waitress or gunicorn) instead of `python app.py`.
- Remove the demo data and demo passwords.
