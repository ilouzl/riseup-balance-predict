# אסימון RiseUp לתוסף

התוסף קורא את תחזית היתרה עם אסימון אישי של RiseUp. המדריך המלא מתוחזק ב-[riseup-oss/mcp](https://github.com/riseup-oss/mcp). כאן מוסבר רק מה שצריך כדי לחבר את התוסף.

- [Quickstart](https://github.com/riseup-oss/mcp/blob/master/docs/quickstart.md) — יצירת האסימון והקריאה הראשונה
- [Authentication](https://github.com/riseup-oss/mcp/blob/master/docs/authentication.md) — מבנה האסימון, הכותרת `Authorization`, תוקף וביטול
- [README](https://github.com/riseup-oss/mcp/blob/master/README.md) — שמות ההרשאות כפי שהן מופיעות בדף (למשל תקציב, יתרות בנק)

## איפה מדביקים את האסימון

בדפדפן, אחרי טעינת התוסף:

1. באתר RiseUp (`input.riseup.co.il`) לוחצים על **תחזית יתרה**, או פותחים את אפשרויות התוסף (הדף `forecast.html`).
2. מדביקים את האסימון בשדה. הוא מוסתר.
3. **בדיקה** פונה רק אל `GET /api/external/balances/current`. היא לא מציגה את היתרות ולא שומרת את האסימון.
4. **שמירה** שומרת את האסימון וטוענת את התחזית.
5. **מחיקה** מוחקת את האסימון מהמכשיר.

## יצירת האסימון

1. נכנסים ל-[https://input.riseup.co.il/developer/tokens](https://input.riseup.co.il/developer/tokens) כשמחוברים ל-RiseUp. יצירת אסימון דורשת את אותו אימות דו־שלבי כמו בהתחברות.
2. לוחצים על **Create new token**, נותנים לו שם, מסמנים את ההרשאות, ואז מאשרים.
3. התוסף הזה צריך את שתי ההרשאות האלה:
   - `balances:read` — בדף: **יתרות בנק**
   - `budget:read` — בדף: **תקציב**

   תחזית היתרה (`GET /api/external/future-balances`) דורשת את שתיהן. אי אפשר להוסיף הרשאה לאסימון קיים, ולכן יוצרים אסימון חדש.
4. מעתיקים אותו מיד. האסימון מוצג פעם אחת. הוא מתחיל ב־`riseup_pat_`. לפי המדריך הוא תקף ל־30 יום. אחרי כן הבקשות מחזירות `401`, וצריך ליצור אסימון חדש.
5. כדי לבטל אותו, מוצאים אותו לפי השם באותו דף ולוחצים על **Revoke**.

רשימת כל ההרשאות, ולא רק שתי ההרשאות שהתוסף צריך, נמצאת ב-[quickstart](https://github.com/riseup-oss/mcp/blob/master/docs/quickstart.md) וב-[authentication](https://github.com/riseup-oss/mcp/blob/master/docs/authentication.md).

## פרטיות ואבטחה

- האסימון נשמר רק ב-`chrome.storage.local` או ב-`browser.storage.local`, על המכשיר הזה. התוסף לא משתמש ב-`storage.sync`.
- הוא לא נכתב ללוג, לא מוצג אחרי השמירה, ונשלח רק אל `https://input.riseup.co.il`, בכותרת `Authorization: Bearer`.
- לפי המדריך של RiseUp, האסימון מיועד לקריאה בלבד. אי אפשר לשנות איתו את החשבון.
- אין לשתף את האסימון, אין להדביק אותו בצ'אט, ואין לשמור אותו בקוד או בתמונה.
- אם המחשב אבד או שהאסימון נחשף, מבטלים אותו בדף האסימונים ויוצרים אסימון חדש.
