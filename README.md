# نئوبنر | سیستم تبادل بنر بدون دیتابیس

سیستم مدیریت و تبادل بنر استاتیک، فارسی و واکنش‌گرا برای GitHub Pages. داده‌های داشبورد، کمپین‌ها، جایگاه‌ها و زمان‌بندی در `localStorage` مرورگر ذخیره می‌شوند؛ بنابراین برای اجرای هسته سیستم نیازی به دیتابیس ندارید.

## امکانات

- داشبورد آمار نمایش، کلیک، CTR و ظرفیت کاربران
- سقف شبکه: حداکثر **۱۰۰ کاربر**
- ساخت و مدیریت کمپین و جایگاه تبلیغاتی
- تنظیم روزها و ساعات نمایش (ساعت تهران)
- گزارش عملکرد و خروجی JSON برای پشتیبان‌گیری
- ورود بدون فرم ثبت‌نام با GitHub OAuth
- قابل انتشار مستقیم روی GitHub Pages
- Worker سبک Cloudflare برای OAuth؛ بدون ذخیره‌سازی دیتابیس

## انتشار روی GitHub Pages

در تنظیمات مخزن، از مسیر **Settings → Pages**، شاخه `main` و پوشه `/ (root)` را انتخاب کنید.

## فعال‌سازی ورود با GitHub و Cloudflare

1. در GitHub از مسیر Developer settings → OAuth Apps یک OAuth App بسازید.
2. آدرس callback را روی آدرس Worker بگذارید، مثلاً `https://auth.example.com/auth/callback`.
3. Worker را با Wrangler منتشر کنید:

```bash
npm install -g wrangler
wrangler login
wrangler secret put GITHUB_CLIENT_ID
wrangler secret put GITHUB_CLIENT_SECRET
wrangler secret put SESSION_SECRET
wrangler deploy
```

4. مقدارهای `GITHUB_CLIENT_ID`، `GITHUB_CLIENT_SECRET` و `SESSION_SECRET` را در Secretهای Worker با همین نام ثبت کنید.
5. Worker آماده پروژه روی `https://neobanner-auth.e311010b6d8b0745c180f2265a7f7dc2.workers.dev` قرار گرفته و callback آن `/auth/callback` است.

> برای شبکه‌های عمومی بزرگ، شمارنده کاربران باید در یک سرویس سمت‌سرور نگهداری شود. این نسخه عمداً بدون دیتابیس است و سقف ۱۰۰ نفر را برای محیط/حساب محلی اعمال می‌کند؛ Worker احراز هویت را بدون دیتابیس انجام می‌دهد.
