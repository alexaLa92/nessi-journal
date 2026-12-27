# שירות התזכורות

Worker של Cloudflare (מסלול חינמי) שרץ כל 5 דקות, קורא את הרישומים של המשפחה ושולח Web Push לטלפונים שנרשמו ב-v3. עובד גם כשהאפליקציה סגורה.

- `due.js` מחליט מה להזכיר, `webpush.js` מצפין ושולח, `firestore.js` קורא את הנתונים, `worker.js` מחבר הכול. לוח הזמנים משותף עם האפליקציה ב-`v3/schedule.js`.
- סוד אחד: `FAMILY_CODE`, קוד המשפחה. המאגר ציבורי, אז לא כותבים אותו בקובץ.
- השירות נכנס ל-Firebase כמו טלפון במשפחה (כניסה אנונימית), ולא צריך מפתח ניהול. מפתח השליחה נוצר לבד ונשמר ב-Durable Object.
- השירות כותב ב-`settings.push` מפתח ציבורי וזמן פעילות. אם הוא שותק יותר משעתיים וחצי, האפליקציה חוזרת להזכיר בעצמה כשהיא פתוחה.

## חיבור (פעם אחת)
1. ב-[Cloudflare](https://dash.cloudflare.com/?to=/:account/workers-and-pages): Workers & Pages, אחר כך Create application, ואז GitHub.
2. בוחרים את `nessi-journal`. השם חייב להיות `nessi-reminders`. לוחצים Save and Deploy.
3. ב-Worker: Settings, אחר כך Variables and Secrets, ואז Add. סוג Secret, שם `FAMILY_CODE`, ערך: קוד המשפחה. לוחצים Deploy.
4. אחרי 5 דקות פותחים את כתובת ה-`workers.dev` של השירות. צריך להופיע "פועל".

## בדיקות
`npm test`. להרצה מקומית מול אמולטור: `npx wrangler dev --test-scheduled` עם המשתנים `PROJECT_ID`, `AUTH_URL`, `TOKEN_URL`, `DATA_URL`, `FAMILY_CODE`.
