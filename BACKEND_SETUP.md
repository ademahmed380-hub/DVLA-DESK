# Connect DVLA Desk to Supabase

This guide connects the app to a hosted Supabase project. It is written for a first setup and does not require Docker. The Supabase CLI is already installed for this project.

## What you need

- A Supabase account and a new project for DVLA Desk.
- The project URL and **publishable** key from Supabase.
- Your database password, which you chose when creating the project. Keep it private; the CLI will ask for it when needed.

Do not use a Supabase **secret** key in the browser or in a `VITE_` variable. This app only needs the publishable key in its frontend.

## Step 1: Create a Supabase project

1. Open [Supabase](https://supabase.com/dashboard) and sign in.
2. Click **New project** and choose your organization.
3. Name it `dvla-desk` and create a strong database password. Save that password somewhere private.
4. Choose a region close to the people who will use the app, then create the project.
5. Wait for the project to finish provisioning.

Use a new project for this setup. The migrations create the DVLA Desk tables, access rules, workflows, attachment storage, and standard department records.

## Step 2: Copy the two browser connection values

1. In the Supabase project, open **Connect**.
2. Copy the **Project URL** and the **Publishable key**. If Supabase only shows a legacy `anon` key, that works too.
3. In the DVLA Desk folder, open the ready-made `.env.local` file. It may be hidden in the editor because it is ignored by Git. To open it, use **Terminal > New Terminal** in VS Code and run `notepad .env.local` from the project folder.

4. Replace the two blank values with the ones from Supabase:

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
```

Keep the URL and publishable key private to your local setup. Never put a `secret` or `service_role` key in this file.

## Step 3: Apply the database setup

Open PowerShell in the DVLA Desk project folder and run these commands one at a time:

```powershell
supabase login
```

Follow the sign-in steps shown by the CLI. Then link this folder to your Supabase project. Replace `YOUR_PROJECT_REF` with the part before `.supabase.co` in your Project URL:

```powershell
supabase link --project-ref YOUR_PROJECT_REF
```

The CLI may ask for your database password. Enter it in the terminal prompt; do not paste it into chat or a source file.

Apply the project's database migrations:

```powershell
supabase db push
```

Read the migration list before confirming. It should show files `0001` through `0011` from this project's `supabase/migrations` folder. Migrations `0006` through `0011` grant the app roles their required table privileges and update the centre's department list while keeping row-level security enabled. Confirm the push. Do not confirm if the CLI shows migrations that you do not recognize.

## Step 4: Add the first staff login

Public sign-ups are disabled. Create your first account through the Supabase Dashboard:

1. Open **Authentication → Users**.
2. Choose **Add user** and create your administrator account with your work email and a strong password. If the dashboard offers email confirmation, mark this first account as confirmed.
3. Copy the user's **UUID** from the user details.
4. Open **SQL Editor → New query** in Supabase.
5. Paste the SQL below. Replace `AUTH_USER_UUID`, `ADMIN_EMAIL`, and `ADMIN_USERNAME` with the details you just created, then click **Run**.

```sql
insert into public.staff (
  id, full_name, username, email, department_id, role, job_title, account_status
)
select
  'AUTH_USER_UUID',
  'Centre Administrator',
  'ADMIN_USERNAME',
  'ADMIN_EMAIL',
  d.id,
  'administrator',
  'Centre Administrator',
  'Active'
from public.departments d
where d.code = 'HR';
```

This connects the Auth user to the staff profile and gives that profile the administrator role. Do not run it twice for the same account.

## Step 5: Deploy staff management

Back in PowerShell, deploy the function that lets the administrator add staff from DVLA Desk:

```powershell
supabase functions deploy admin-manage-staff
```

Supabase provides the function's server-side keys. Keep secret keys on Supabase's server; the app does not need them.

## Step 6: Allow localhost password reset links

Vite normally starts DVLA Desk at `http://localhost:3000`; if that port is busy, it may choose `3001` instead. Use the actual address printed in the terminal.

1. In Supabase, open **Authentication → URL Configuration**.
2. Set **Site URL** to `http://localhost:3000`.
3. Add these **Redirect URLs**:
   - `http://localhost:3000/**`
   - `http://127.0.0.1:3000/**`
   - `http://localhost:3001/**`
   - `http://127.0.0.1:3001/**`

Password sign-in does not need this redirect list, but password reset links do.

## Step 7: Restart and sign in

1. Stop the current Vite server in the terminal where it is running by pressing **Ctrl+C**.
2. Start it again from the DVLA Desk folder:

```powershell
npm run dev
```

3. Open the localhost address Vite prints. If port 3000 is busy, Vite may use 3001.
4. Sign in with the administrator email and password created in Step 4.
5. In DVLA Desk, use **Administration → Staff** to add other staff accounts.

The sign-in page should now say **Supabase Authentication Connected** instead of **Local Storage Mode**.

## If something goes wrong

- **Still says Local Storage Mode:** check spelling in `.env.local`, confirm the Project URL and publishable key are both filled in, and restart Vite.
- **Invalid login credentials:** make sure the Auth user exists, the email is confirmed, and the password is correct.
- **Login works but the workspace will not load:** check that all eleven migrations were pushed and that the Auth user's UUID has a row in `public.staff`.
- **Adding staff fails:** check that `admin-manage-staff` deployed successfully and that the signed-in staff row has role `administrator` and status `Active`.
- **Password reset link reports an invalid redirect:** add the exact localhost port shown by Vite under **Authentication → URL Configuration**.

## Useful references

- [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys)
- [Supabase database migrations](https://supabase.com/docs/guides/deployment/database-migrations)
- [Supabase Auth users](https://supabase.com/docs/guides/auth/users)
- [Deploy Supabase Edge Functions](https://supabase.com/docs/guides/functions/deploy)
