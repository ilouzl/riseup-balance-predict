# אסימון RiseUp לתוסף

התוסף קורא את תחזית היתרה עם אסימון אישי (Personal Access Token) של RiseUp. המדריך המלא מתוחזק ב-[riseup-oss/mcp](https://github.com/riseup-oss/mcp). כאן רק מה שצריך כדי לחבר את התוסף, בעברית, עם אותם צעדים באנגלית.

The full guide is maintained upstream. This page is the short version for the extension.

- [Quickstart](https://github.com/riseup-oss/mcp/blob/master/docs/quickstart.md) — יצירת האסימון והקריאה הראשונה
- [Authentication](https://github.com/riseup-oss/mcp/blob/master/docs/authentication.md) — מבנה האסימון, הכותרת `Authorization`, תוקף וביטול
- [README](https://github.com/riseup-oss/mcp/blob/master/README.md) — שמות ההרשאות כפי שהן מופיעות בדף (למשל תקציב, יתרות בנק)

## איפה מדביקים את האסימון

בדפדפן, אחרי טעינת התוסף:

1. באתר RiseUp (`input.riseup.co.il`) לוחצים על **תחזית יתרה**, או פותחים את אפשרויות התוסף (הדף `forecast.html`).
2. מדביקים את האסימון בשדה. השדה מוסתר.
3. **בדיקה** קוראת את `GET /api/external/balances/current` בלבד. היא לא מציגה יתרות ולא שומרת.
4. **שמירה** שומרת את האסימון וטוענת את התחזית.
5. **מחיקה** מוחקת את האסימון מהמכשיר.

In the browser, open the forecast from the RiseUp site or from the extension options, paste the token, then test, save, or remove it.

## יצירת האסימון

1. נכנסים ל-[https://input.riseup.co.il/developer/tokens](https://input.riseup.co.il/developer/tokens) כשמחוברים ל-RiseUp. יצירת אסימון דורשת את אותו אימות דו-שלבי כמו ההתחברות.
2. לוחצים על **Create new token**, נותנים שם (label), מסמנים את ההרשאות, ואז מאשרים.
3. לתוסף הזה צריך את שתיהן:
   - `balances:read` — בדף: **יתרות בנק**
   - `budget:read` — בדף: **תקציב**

   תחזית היתרה (`GET /api/external/future-balances`) דורשת את שתיהן. אי אפשר להוסיף הרשאה לאסימון קיים; יוצרים אסימון חדש.
4. מעתיקים מיד. האסימון מוצג פעם אחת. הוא מתחיל ב-`riseup_pat_`. לפי המדריך הוא תקף 30 יום. אחרי כן הקריאות חוזרות `401`, ויוצרים אסימון חדש.
5. לביטול: באותו דף מוצאים את האסימון לפי השם ולוחצים **Revoke**.

Open the developer tokens page while logged in, click **Create new token**, select `balances:read` and `budget:read`, then copy the token. It is shown only once. Revoke it from that same page.

רשימת כל ההרשאות, ולא רק השתיים שהתוסף צריך, נמצאת ב-[quickstart](https://github.com/riseup-oss/mcp/blob/master/docs/quickstart.md) וב-[authentication](https://github.com/riseup-oss/mcp/blob/master/docs/authentication.md).

## פרטיות ואבטחה

- האסימון נשמר רק ב-`chrome.storage.local` / `browser.storage.local` על המכשיר הזה. התוסף לא משתמש ב-`storage.sync`.
- הוא לא נכתב ללוג, לא מוצג אחרי השמירה, ולא נשלח לשום כתובת מלבד `https://input.riseup.co.il` בכותרת `Authorization: Bearer`.
- לפי מדריך RiseUp האסימון הוא לקריאה בלבד. אי אפשר איתו לשנות את החשבון.
- לא לשתף את האסימון, לא להדביק אותו בצ'אט, ולא לשמור אותו בקוד או בתמונה.
- אם מחשב אבד או שהאסימון נחשף, מבטלים אותו בדף האסימונים ויוצרים חדש.

The token is local-only, masked in the field, and sent only to RiseUp. Treat it like a password.
