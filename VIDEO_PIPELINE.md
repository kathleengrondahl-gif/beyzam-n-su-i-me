# PURE — Apple-Style Gerçekçi Video & Scroll Scrubbing Rehberi

Bu proje artık **Apple'ın kendi ürün sayfalarındaki** gibi çalışan hibrit bir sinema oynatıcısına sahip:

1. **Şu an varsayılan (hazır):** `assets/keyframes/` altındaki 7 adet 8K fotorealistik stüdyo karesi ile pürüzsüz kaydırma, parallax, aroma geçişi ve etkileşimli dalga efektleri çalışır.
2. **MP4 Video Modu (Anında Önizleme veya Kalıcı):**
   - Üst menüdeki **`🎬 Stüdyo Kareleri`** butonuna tıklayıp bilgisayarından herhangi bir `.mp4` / `.webm` videoyu seçerek anında scroll ile test edebilirsin.
   - Kalıcı olması için videoyu `assets/video/hydrate_scrub.mp4` adıyla kaydetmen yeterli; sayfa otomatik algılar.
3. **WebP Kare Dizisi Modu (En Akıcı — Apple Standardı, 60–120 FPS):**
   - Videonu `ffmpeg` ile `assets/frames/frame_0001.webp` ... formatına bölüp `assets/frames/manifest.json` oluşturduğunda sayfa otomatik olarak yüksek FPS kare dizisi moduna geçer.

---

## Adım 1: AI Video Üretimi (Veo 3 / Kling 2.1 / Runway Gen-4 / Luma Ray 2)

`assets/keyframes/` klasöründeki görselleri **Start Frame → End Frame** (İlk Kare → Son Kare) olarak kullan:

### Klip 1: Hero → Yan Profil (5 sn)
- **Start Frame:** `assets/keyframes/01-hero.jpg`
- **End Frame:** `assets/keyframes/02-profile.jpg`
- **Prompt:**
  > Ultra-smooth slow Apple commercial robotic camera orbit moving down and around a heavy-bottomed crystal glass of pure water on a pitch-black seamless studio floor. Gentle organic water ripples shimmering with crisp white and ice-blue rim reflections, refracted blue caustics gliding softly on the glossy black floor, 24fps cinema, zero cuts, zero flicker.

### Klip 2: Yan Profil → Su Yüzeyi Macro (5 sn)
- **Start Frame:** `assets/keyframes/02-profile.jpg`
- **End Frame:** `assets/keyframes/03-surface.jpg`
- **Prompt:**
  > Seamless cinematic macro camera dolly gliding upward and zooming intimately into the shimmering rippling water surface inside the crystal glass. Tiny rising air bubbles, glistening white and cyan specular highlights across the curved glass rim against pure black darkness, ultra-smooth slow motion, Apple commercial aesthetic.

### Klip 3: Su Yüzeyi → Sualtı Derin Dalış (5 sn)
- **Start Frame:** `assets/keyframes/03-surface.jpg`
- **End Frame:** `assets/keyframes/04-underwater.jpg`
- **Prompt:**
  > Seamless continuous camera plunge diving straight down through the rippling water surface into an atmospheric dark-blue underwater macro world. Ethereal ice-blue volumetric light rays streaming from above, delicate sparkling air bubbles rising past the lens, slow cinematic flow, zero cuts.

### Klip 4: Sualtı → 3/4 Stüdyo Aroma Sahnesi (5 sn)
- **Start Frame:** `assets/keyframes/04-underwater.jpg`
- **End Frame:** `assets/keyframes/05-flavor-pure.jpg`
- **Prompt:**
  > Smooth cinematic camera pulling back upward out of crystal clear water into a pitch-black luxury studio, settling into a sleek three-quarter product angle of the heavy crystal glass with sparkling water ripples and glowing blue floor caustics.

---

## Adım 2: Klipleri Birleştir ve Scroll İçin Optimize Et (`ffmpeg`)

### 1) Klipleri tek bir sinematik videoda birleştir:
```bash
ffmpeg -i clip1.mp4 -i clip2.mp4 -i clip3.mp4 -i clip4.mp4 -filter_complex "[0:v][1:v][2:v][3:v]concat=n=4:v=1:a=0[v]" -map "[v]" master.mp4
```

### 2A) Apple Standardı WebP Kare Dizisi (Önerilen — Sıfır Takılma):
```bash
ffmpeg -i master.mp4 -vf "fps=15,scale=1920:-1" -c:v libwebp -q:v 82 assets/frames/frame_%04d.webp
```
Ardından `assets/media-config.json` dosyasında `"mode": "sequence"` ve `"count": 300` (üretilen kare sayısı) olarak güncelle.

### 2B) Alternatif — Tek Dosya All-Keyframe MP4:
```bash
ffmpeg -i master.mp4 -vf "scale=1920:-1" -c:v libx264 -g 1 -keyint_min 1 -crf 20 -pix_fmt yuv420p -an assets/video/hydrate_scrub.mp4
```
Ardından `assets/media-config.json` dosyasında `"mode": "video"` yap (veya hiç ayar değiştirmeden üst menüdeki **`🎬 Stüdyo Kareleri`** butonundan `.mp4` dosyanı direkt seçip önizle).
