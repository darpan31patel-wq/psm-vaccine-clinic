# PSM Follow-up (B12 and travel reminders): setting it up

A separate site from the flu and COVID clinic, with two tabs at the top: **🔋 B12** and **✈️ Travel**. Each has two parts. **1 Register** (B12) or **1 Add vaccines** (Travel) records what was given; a mobile or an email is required. Travel lets you tick every vaccine given that day, each with its own dose and next due date. **2 Follow-up** shows who is due their next dose, with Text (copies a reminder to paste into your texting app), Email (opens your email with the reminder written), Called, Booked and Not coming. **Find on RAVS** fills in the patient's details through the PSM RAVS Helper (one look-up per press). B12 and travel jabs are not recorded on RAVS: this site is their record.

Takes about 10 minutes. Use Chrome signed in to the pharmacy Google account.

## 1. Make its own data sheet

1. Go to [sheets.new](https://sheets.new).
2. Name it **B12 and Travel (app data)**.

## 2. Add the site to the sheet

1. In that sheet, click **Extensions → Apps Script**.
2. In `Code.gs`, delete what's there and paste in everything from our `b12-travel/Code.gs`.
3. Click the **+** next to Files, choose **HTML**, and name it exactly `Index`. Paste in everything from our `b12-travel/Index.html`.
4. Click the gear (**Project Settings**), tick **Show "appsscript.json" manifest file in editor**, then open `appsscript.json` and replace it with ours.
5. Click **Save**.

## 3. Turn it on

1. **Deploy → New deployment**, gear next to "Select type", choose **Web app**.
2. **Execute as: Me**, **Who has access: Only myself**. Click **Deploy**, then **Authorise access** with the pharmacy account (Advanced → Go to … → Allow).
3. Copy the **Web app URL** and bookmark it on every computer as **Follow-up (B12 and Travel)**.
4. Back in the editor, choose `turnOnBackups` in the function list at the top and press **Run**. A copy of the sheet is then saved to the Drive folder "PSM B12 and Travel backups" every night.

## 4. First time

1. Open the site, press **⚙️ Settings**, type the staff names (one per line) and press **Save**.
2. Choose **Your name** at the top right on each computer (it clears each day).

## RAVS Helper

Find on RAVS needs the PSM RAVS Helper **0.6.2 or later** in that Chrome, with RAVS open and logged in. The helper links itself to the first copy of the site it sees, separately from the clinic app. The site can only ask the helper to look a patient up; it can't record anything on RAVS.

## Updates

The screen loads from GitHub, so changes go live by themselves about 5 minutes after they are merged. Only a change to `Code.gs` needs pasting again (then **Deploy → Manage deployments → pencil → New version → Deploy**).

## Where the data is

The **Jabs** tab of the sheet, one row per jab. **Changes** logs every add, edit and delete with who did it. Please don't rename or reorder the columns.
