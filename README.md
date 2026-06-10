# 🌿 IoT Tarım Yönetim Paneli (IoT Agriculture Dashboard)

Bu proje; tarımsal alanlardan veya seralardan toplanan sensör verilerini (hava sıcaklığı, hava nemi, toprak sıcaklığı, enerji tüketimi) anlık olarak izlemek, görselleştirmek ve yönetmek için geliştirilmiş modern ve dinamik bir web arayüzüdür. 

Uygulama, **MQTT (WebSockets)** protokolü üzerinden ESP32 gibi IoT cihazlarıyla çift yönlü haberleşir ve **Gemini 2.5 Flash** yapay zeka modeli ile geçmiş sensör verilerini analiz ederek kullanıcılara durum değerlendirmesi sunar.

---

## ✨ Özellikler

- **Anlık Sensör Takibi:** Hava sıcaklığı, nem, toprak sıcaklığı ve enerji tüketimi verilerinin kartlar üzerinden anlık takibi.
- **Dinamik Grafik Görselleştirmeleri:** Son 20 veri noktasını içeren, pürüzsüz geçişli ve açıklayıcı 4 farklı çizgi grafik (Chart.js & React-Chartjs-2).
- **Bitki Profili Seçimi:** ESP32 cihazına MQTT (`tarim_isitma/1/kontrol` konusu üzerinden `PROFIL:Marul`, `PROFIL:Fesleğen`, `PROFIL:Nane` vb.) komutları göndererek sera sıcaklık profilini uzaktan güncelleme.
- **Web Tarayıcı Bildirimleri:** 
  - Isıtıcının açılıp/kapanma durumunun anlık bildirimi (örneğin: 🔥 Isıtıcı AÇILDI).
  - Dakikada bir güncel durum özetini içeren periyodik tarayıcı bildirimleri.
- **Gemini Yapay Zeka Analizi:** Belirtilen saat aralığındaki geçmiş sensör verilerini toplayarak Gemini API üzerinden Türkçe durum yorumlaması ve öneriler alma.
- **CSV Dışa Aktarma:** Toplanan geçmiş verileri Excel ile tam uyumlu (Türkçe karakter desteği için BOM ve `;` ayırıcısı ile) tek tıkla bilgisayara indirme.
- **Canlı MQTT Log Ekranı:** MQTT bağlantı hareketlerini ve gelen ham verileri takip edebileceğiniz konsol arayüzü.

---

## 🛠️ Teknolojiler ve Bağımlılıklar

Projede kullanılan başlıca kütüphaneler ve araçlar şunlardır:

- **Framework & Derleyici:** React 19, Vite 8
- **İletişim:** `mqtt` (HiveMQ Cloud WSS bağlantısı için)
- **Grafik Kütüphanesi:** `chart.js`, `react-chartjs-2`
- **İkonlar:** `lucide-react`
- **Yapay Zeka SDK'sı:** `@google/genai` (Gemini API Entegrasyonu)
- **Stil:** Özel cam efekti (Glassmorphism) içeren modern CSS

---

## 📋 Sistem Gereksinimleri

Projeyi kendi bilgisayarınızda çalıştırmadan önce aşağıdaki gereksinimlerin yüklü olduğundan emin olun:

- [Node.js](https://nodejs.org/) (v18.0.0 veya daha yeni bir sürüm)
- **npm** (Node.js ile birlikte kurulur)
- Aktif bir HiveMQ Cloud veya uyumlu MQTT Broker hesabı
- Google AI Studio üzerinden alınmış bir **Gemini API Anahtarı**

---

## 🚀 Kurulum ve Çalıştırma

Projeyi yerel makinenizde çalıştırmak için sırasıyla aşağıdaki adımları uygulayın:

### 1. Depoyu Klonlayın veya İndirin
Projeyi bilgisayarınıza indirdikten sonra terminalde proje dizinine gidin:
```bash
cd web-app
```

### 2. Bağımlılıkları Yükleyin
Gerekli tüm npm paketlerini yüklemek için şu komutu çalıştırın:
```bash
npm install
```

### 3. Çevre Değişkenlerini Tanımlayın (.env)
Proje kök dizininde bir `.env` dosyası oluşturun ve aşağıdaki değişkenleri kendi MQTT ve Gemini bilgilerinizle doldurun (Mevcut örnek değerler aşağıdadır):

```env
VITE_MQTT_BROKER=wss://c7c401e3bfbf4ea3b5bc57bfa47d0ecc.s1.eu.hivemq.cloud:8884/mqtt
VITE_MQTT_USER=kullanici_adiniz
VITE_MQTT_PASSWORD=sifreniz
VITE_MQTT_TOPIC=tarim_isitma/1/telemetry
VITE_GEMINI_API_KEY=AIzaSy... (Gemini API Anahtarınız)
```

### 4. Geliştirici Sunucusunu Başlatın
Uygulamayı yerel sunucuda test etmek için:
```bash
npm run dev
```

Terminalde beliren yerel adrese (varsayılan: `http://localhost:5173`) tıklayarak tarayıcınızda yönetim panelini kullanmaya başlayabilirsiniz!

### 5. Canlıya Hazırlama (Build)
Uygulamayı yayına almak amacıyla optimize edilmiş üretim dosyalarını oluşturmak için:
```bash
npm run build
```

Derlenen statik dosyalar `dist/` klasöründe yer alacaktır.

---

## 📁 Klasör Yapısı

```text
web-app/
├── public/             # Statik varlıklar
├── src/
│   ├── assets/         # Görseller ve stil dışı dosyalar
│   ├── App.css         # Dashboard tasarımları ve cam efekt stilleri
│   ├── index.css       # Genel sıfırlama, renk paletleri ve font ayarları
│   ├── App.jsx         # Ana uygulama bileşeni ve MQTT/AI/CSV mantığı
│   └── main.jsx        # React giriş noktası (entry point)
├── .env                # Gizli çevre değişkenleri (MQTT & Gemini API anahtarı)
├── eslint.config.js    # Kod standartları ve kuralları
├── index.html          # Ana HTML şablonu
├── package.json        # Paket bağımlılıkları ve npm betikleri
├── requirements.txt    # Proje gereksinim özet belgesi
└── vite.config.js      # Vite yapılandırma dosyası
```
