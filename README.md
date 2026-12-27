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
5. Worker آماده پروژه روی `https://neobanner-auth.shsdolby.workers.dev` قرار گرفته و callback آن `/auth/callback` است.

> برای شبکه‌های عمومی بزرگ، شمارنده کاربران باید در یک سرویس سمت‌سرور نگهداری شود. این نسخه عمداً بدون دیتابیس است و سقف ۱۰۰ نفر را برای محیط/حساب محلی اعمال می‌کند؛ Worker احراز هویت را بدون دیتابیس انجام می‌دهد.

## بهره‌برداری واقعی

پس از ورود با GitHub، از بخش «جایگاه‌های بنر» یک سایت ثبت کنید. فقط سایت‌هایی با حداقل ۱۰۰ بازدید روزانه پذیرفته می‌شوند. بعد از ثبت سایت، کد Widget همان سایت را کپی کنید و قبل از `</body>` سایت مقصد قرار دهید:

```html
<script src="https://neobanner-auth.shsdolby.workers.dev/widget.js" data-site-id="SITE_ID" data-position="bottom-right"></script>
```

پارامتر `data-position` می‌تواند `bottom-right`، `bottom-left`، `top-right` یا `top-left` باشد. Widget به‌صورت شناور روی سایت نمایش داده می‌شود، لینک کلیک را ثبت می‌کند و نشان «تبلیغ با نئوبنر» را زیر بنر قرار می‌دهد.

آمار مرکزی در Cloudflare KV ذخیره می‌شود. Worker درخواست‌های رباتی، Origin نامعتبر و تکرارهای سریع از یک IP برای همان سایت را فیلتر می‌کند. این ضدتقلب پایه برای شروع فعال است؛ برای شبکه‌های بزرگ‌تر می‌توان WAF و Turnstile را نیز اضافه کرد.

## SEO و ثبت دستی Search Console

صفحه اصلی و صفحه سوالات متداول دارای عنوان، توضیحات، canonical، Open Graph، داده ساختاریافته و لینک داخلی مرتبط با تبادل بنر، تبلیغ کسب‌وکارهای نوپا و ترافیک رایگان هستند. `sitemap.xml` هر دو صفحه عمومی را معرفی می‌کند و `robots.txt` مسیرهای عمومی را برای خزش باز می‌گذارد. این تنظیمات به کشف و فهم بهتر محتوا کمک می‌کنند، اما رتبه یا نمایش برای هیچ جست‌وجوی خاصی را تضمین نمی‌کنند.

ثبت مالکیت در Google Search Console باید دستی توسط مالک انجام شود: property دامنه یا URL prefix مربوط به سایت را اضافه کنید، یکی از روش‌های پیشنهادی (فایل HTML، تگ HTML یا DNS) را طبق دستورالعمل Google تکمیل کنید، سپس sitemap را با آدرس `https://neobanner.pages.dev/sitemap.xml` در بخش Sitemaps ثبت کنید. وضعیت ایندکس و خطاهای خزش را نیز همان‌جا بررسی کنید؛ این پروژه دسترسی یا ثبت خودکار در Search Console ندارد.
