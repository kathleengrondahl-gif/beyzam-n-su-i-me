# PURE — iOS & Android Arka Plan Bildirimi (13:00–23:00) Kurulum Rehberi

Bu proje artık tam **PWA + Gerçek Arka Plan Web Push Sunucusu (`server.js`)** içerir.

## 1. Aktif Saat & Sessiz Mod Kuralı (`13:00 – 23:00`)
- **13:00 – 22:59 arası:** Belirlediğin periyotta (varsayılan 60 dk) hem **iOS** hem **Android** kilit ekranına push bildirimi gönderilir.
- **23:00 – 12:59 arası (Sessiz Mod):** Kesinlikle bildirim veya ses gönderilmez.
- **13:00 olduğunda:** Otomatik olarak *"13:00 Su Ritmin Başladı 💧"* bildirimiyle günlük döngü yeniden başlar.
- Saat dilimi tarayıcıdan otomatik (`Europe/Istanbul`) alınır, sunucu yurt dışında bile olsa Türkiye saatine göre çalışır.

## 2. Yerelde Çalıştırma
```bash
npm start
```
Sunucu `http://127.0.0.1:8765` adresinde açılır. VAPID push anahtarları ilk çalışmada `data/vapid.json` içine otomatik üretilir.

## 3. iPhone (iOS) & Android’de Telefona Bildirim Alma (HTTPS Gerekli)
Apple (iOS 16.4+) ve Android Web Push, güvenlik gereği yalnızca **HTTPS** adreslerinde çalışır.

### En Hızlı Test (Kendi Bilgisayarından 10 Saniyede HTTPS Link):
```bash
npx cloudflared tunnel --url http://127.0.0.1:8765
```
Sana `https://xxxx.trycloudflare.com` şeklinde anında gerçek bir HTTPS linki verir.

### 7/24 Ücretsiz / Kalıcı Yayınlama (Telefon Ekranı Kapalıyken Bile Çalışsın):
- **Render.com / Railway / Fly.io** üzerinde yeni bir Node Web Service oluşturup `npm start` ile bu klasörü deploy etmen yeterli (otomatik HTTPS verir).

### Telefonda Kurulum Adımları:
- **Android (Chrome):** HTTPS linkini aç → Section 6'da **`📱 Mobil Bildirim Aç`** butonuna bas → İzin ver → İstersen "Ana Ekrana Ekle" yap → **`🔔 Push Testi`** ile kilit ekranı bildirimini anında gör!
- **iPhone (iOS 16.4+ Safari):**
  1. HTTPS linkini **Safari** ile aç.
  2. Alttaki **Paylaş (⬆️)** simgesine dokun → **Ana Ekrana Ekle (Add to Home Screen)** de.
  3. Ana ekrana gelen **PURE** uygulamasına dokunup aç.
  4. Section 6'da **`📱 Mobil Bildirim Aç`** → İzin Ver → **`🔔 Push Testi`** butonuna bas!
