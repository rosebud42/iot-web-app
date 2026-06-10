import React, { useState, useEffect, useRef } from 'react';
import mqtt from 'mqtt';
import { Line } from 'react-chartjs-2';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler
} from 'chart.js';
import { Activity, Thermometer, Bell, Leaf, Settings, Radio, BrainCircuit, Droplets, Wind } from 'lucide-react';
import { GoogleGenAI } from '@google/genai';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler
);

const MAX_POINTS = 20;

const emptyChartData = (label, borderColor, bgColor) => ({
  labels: [],
  datasets: [
    {
      label,
      data: [],
      borderColor,
      backgroundColor: bgColor,
      borderWidth: 2,
      fill: true,
      tension: 0.4,
      pointBackgroundColor: borderColor,
      pointBorderColor: '#fff',
      pointHoverBackgroundColor: '#fff',
      pointHoverBorderColor: borderColor,
    }
  ]
});

const makeChartOptions = (title, titleColor, unit) => ({
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: {
      labels: { color: '#c5c6c7' }
    },
    title: {
      display: true,
      text: title,
      color: titleColor,
      font: { size: 16, family: 'Outfit' }
    },
    tooltip: {
      callbacks: {
        label: ctx => `${parseFloat(ctx.parsed.y).toFixed(1)} ${unit}`
      }
    }
  },
  scales: {
    x: {
      ticks: { color: '#c5c6c7' },
      grid: { color: 'rgba(255,255,255,0.05)' }
    },
    y: {
      ticks: {
        color: '#c5c6c7',
        callback: v => `${parseFloat(v).toFixed(1)} ${unit}`
      },
      grid: { color: 'rgba(255,255,255,0.05)' }
    }
  }
});

function App() {
  const [client, setClient] = useState(null);
  const [connectStatus, setConnectStatus] = useState('Disconnected');
  const [currentData, setCurrentData] = useState(null);
  const [selectedPlant, setSelectedPlant] = useState('');
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [logs, setLogs] = useState([]);
  const [lastDataTime, setLastDataTime] = useState(null); // son veri alım zamanı

  // Bildirim için önceki ısıtıcı durumunu takip et
  const prevIsiticiRef = useRef(null);
  // Periyodik bildirim için güncel veriyi ref'te tut (stale closure'ı önler)
  const currentDataRef = useRef(null);
  const isSubscribedRef = useRef(false);

  // AI Analysis State
  const [historicalData, setHistoricalData] = useState(() => {
    try {
      const saved = localStorage.getItem('iot_history');
      if (!saved) return [];
      return JSON.parse(saved).map(d => ({ ...d, time: new Date(d.time) }));
    } catch { return []; }
  });
  const [analysisHours, setAnalysisHours] = useState(1);
  const [analysisResult, setAnalysisResult] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  // Chart Data — 4 separate charts
  const [havaSicChart, setHavaSicChart] = useState(
    emptyChartData('Hava Sıcaklığı (°C)', '#00ff73', 'rgba(0,255,115,0.15)')
  );
  const [havaNemChart, setHavaNemChart] = useState(
    emptyChartData('Hava Nemi (%)', '#00cfff', 'rgba(0,207,255,0.15)')
  );
  const [toprakSicChart, setToprakSicChart] = useState(
    emptyChartData('Toprak Sıcaklığı (°C)', '#ff9f1c', 'rgba(255,159,28,0.15)')
  );
  const [energiWChart, setEnerjiWChart] = useState(
    emptyChartData('Enerji Tüketimi (W)', '#c77dff', 'rgba(199,125,255,0.15)')
  );
  // Sistem başladığından beri toplam enerji (W·örnekleme): her veri noktasındaki W değerlerinin toplamı
  const [totalEnerji, setTotalEnerji] = useState(0);

  const TEST_MODE = false;

  // TEST MODU
  useEffect(() => {
    if (!TEST_MODE) return;

    addLog('TEST MODU AKTİF: Sahte veriler üretiliyor...');

    const mockHistory = [];
    const nowTime = Date.now();
    for (let i = 24; i >= 0; i--) {
      const time = new Date(nowTime - i * 5 * 60 * 1000);
      const hava_sic = +(20 + Math.random() * 10).toFixed(1);
      const hava_nem = +(40 + Math.random() * 20).toFixed(1);
      const toprak_sic = +(18 + Math.random() * 8).toFixed(2);
      mockHistory.push({ time, value: JSON.stringify({ hava_sic, hava_nem, toprak_sic }) });
    }
    setHistoricalData(mockHistory);

    const applyMockToCharts = (history) => {
      const labels = history.slice(-MAX_POINTS).map(d => d.time.toLocaleTimeString());
      const parse = (arr, key) => arr.slice(-MAX_POINTS).map(d => {
        try { return JSON.parse(d.value)[key]; } catch { return 0; }
      });
      setHavaSicChart(prev => ({ ...prev, labels, datasets: [{ ...prev.datasets[0], data: parse(history, 'hava_sic') }] }));
      setHavaNemChart(prev => ({ ...prev, labels, datasets: [{ ...prev.datasets[0], data: parse(history, 'hava_nem') }] }));
      setToprakSicChart(prev => ({ ...prev, labels, datasets: [{ ...prev.datasets[0], data: parse(history, 'toprak_sic') }] }));
    };

    applyMockToCharts(mockHistory);

    const interval = setInterval(() => {
      const hava_sic = +(20 + Math.random() * 10).toFixed(1);
      const hava_nem = +(40 + Math.random() * 20).toFixed(1);
      const toprak_sic = +(18 + Math.random() * 8).toFixed(2);
      const payload = JSON.stringify({ hava_sic, hava_nem, toprak_sic });
      const now = new Date();
      const timeString = now.toLocaleTimeString();

      setCurrentData({ hava_sic, hava_nem, toprak_sic });
      setHistoricalData(prev => [...prev, { time: now, value: payload }]);

      const updateChart = (setFn, value) => {
        setFn(prev => {
          const newLabels = [...prev.labels, timeString];
          const newData = [...prev.datasets[0].data, value];
          if (newLabels.length > MAX_POINTS) { newLabels.shift(); newData.shift(); }
          return { ...prev, labels: newLabels, datasets: [{ ...prev.datasets[0], data: newData }] };
        });
      };
      updateChart(setHavaSicChart, hava_sic);
      updateChart(setHavaNemChart, hava_nem);
      updateChart(setToprakSicChart, toprak_sic);
    }, 5000);

    return () => clearInterval(interval);
  }, []);

  // MQTT Connection
  useEffect(() => {
    const brokerUrl = import.meta.env.VITE_MQTT_BROKER;
    const username = import.meta.env.VITE_MQTT_USER;
    const password = import.meta.env.VITE_MQTT_PASSWORD;
    const topic = import.meta.env.VITE_MQTT_TOPIC || 'tarim_isitma/1/telemetry';

    if (!brokerUrl || !username || !password) {
      setConnectStatus('Error');
      addLog('HATA: .env dosyasında MQTT Broker bilgileri eksik!');
      return;
    }

    addLog('Connecting to MQTT Broker...');
    const mqttClient = mqtt.connect(brokerUrl, {
      username,
      password,
      clientId: `web_client_${Math.random().toString(16).substring(2, 8)}`,
      protocol: 'wss'
    });

    setClient(mqttClient);

    mqttClient.on('connect', () => {
      setConnectStatus('Connected');
      addLog('Connected to HiveMQ Cloud');
      mqttClient.subscribe(topic, (err) => {
        if (!err) {
          addLog(`Subscribed to topic: ${topic}`);
        } else {
          addLog(`Subscribe error: ${err.message}`);
        }
      });
    });

    mqttClient.on('error', (err) => {
      setConnectStatus('Error');
      addLog(`Connection error: ${err.message}`);
      mqttClient.end();
    });

    mqttClient.on('reconnect', () => {
      setConnectStatus('Reconnecting');
    });

    mqttClient.on('offline', () => {
      setConnectStatus('Disconnected');
      addLog('MQTT Client offline');
    });

    mqttClient.on('message', (t, message) => {
      const payload = message.toString();
      addLog(`New data received: ${payload}`);

      let parsed = null;
      try {
        parsed = JSON.parse(payload);
      } catch {
        addLog('JSON parse error, skipping chart update.');
        return;
      }

      setCurrentData(parsed);
      setLastDataTime(new Date());

      const now = new Date();
      const timeString = now.toLocaleTimeString();

      setHistoricalData(prev => {
        const updated = [...prev, { time: now, value: payload }];
        try {
          localStorage.setItem('iot_history', JSON.stringify(updated));
        } catch { /* localStorage dolu olabilir */ }
        return updated;
      });

      const updateChart = (setFn, value) => {
        if (value === undefined || value === null) return;
        setFn(prev => {
          const newLabels = [...prev.labels, timeString];
          const newData = [...prev.datasets[0].data, parseFloat(value)];
          if (newLabels.length > MAX_POINTS) { newLabels.shift(); newData.shift(); }
          return { ...prev, labels: newLabels, datasets: [{ ...prev.datasets[0], data: newData }] };
        });
      };

      updateChart(setHavaSicChart, parsed.hava_sic);
      updateChart(setHavaNemChart, parsed.hava_nem);
      updateChart(setToprakSicChart, parsed.toprak_sic);
      updateChart(setEnerjiWChart, parsed.enerji_W);

      // Toplam enerji birikmesi
      if (parsed.enerji_W !== undefined) {
        setTotalEnerji(prev => +(prev + parseFloat(parsed.enerji_W)).toFixed(3));
      }
    });

    return () => {
      if (mqttClient) mqttClient.end();
    };
  }, []);

  const addLog = (msg) => {
    setLogs(prev => {
      const newLogs = [{ time: new Date().toLocaleTimeString(), msg }, ...prev];
      return newLogs.slice(0, 50);
    });
  };

  // CSV kolonları
  const CSV_COLUMNS = ['zaman', 'hava_sic', 'hava_nem', 'toprak_sic', 'bitki_turu', 'isitici_karari', 'temsili_donanim', 'enerji_W'];

  const downloadCSV = () => {
    if (historicalData.length === 0) {
      alert('Henüz kaydedilmiş veri yok.');
      return;
    }
    const header = CSV_COLUMNS.join(';');
    const rows = historicalData.map(d => {
      let parsed = {};
      try { parsed = JSON.parse(d.value); } catch { /* skip */ }
      const zaman = d.time instanceof Date ? d.time.toLocaleString('tr-TR') : d.time;
      return [
        zaman,
        parsed.hava_sic ?? '',
        parsed.hava_nem ?? '',
        parsed.toprak_sic ?? '',
        parsed.bitki_turu ?? '',
        parsed.isitici_karari ?? '',
        parsed.temsili_donanim ?? '',
        parsed.enerji_W ?? ''
      ].join(';');
    });
    // BOM ekle — Excel'de Türkçe karakterler için
    const csvContent = '\uFEFF' + [header, ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const fileName = `iot_tarim_${new Date().toISOString().slice(0, 19).replace(/[:.]/g, '-')}.csv`;
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
    addLog(`CSV indirildi: ${fileName} (${historicalData.length} kayıt)`);
  };

  const clearHistory = () => {
    if (!window.confirm(`${historicalData.length} kayıt silinecek. Emin misiniz?`)) return;
    setHistoricalData([]);
    localStorage.removeItem('iot_history');
    addLog('Geçmiş veriler temizlendi.');
  };

  const PLANT_OPTIONS = [
    { name: 'Marul', emoji: '🥬', id: 1 },
    { name: 'Fesleğen', emoji: '🌿', id: 2 },
    { name: 'Nane', emoji: '🍃', id: 3 },
  ];

  const handleSetPlant = (plantName) => {
    if (!plantName) return;
    if (client && client.connected) {
      client.publish('tarim_isitma/1/kontrol', `PROFIL:${plantName}`);
      setSelectedPlant(plantName);
      addLog(`Bitki profili ayarlandı: ${plantName}`);
    } else {
      alert('MQTT bağlantısı yok!');
    }
  };

  const handleToggleSubscription = () => {
    setIsSubscribed(!isSubscribed);
    if (!isSubscribed) {
      addLog("Subscribed to automatic web notifications.");
      if ("Notification" in window) {
        Notification.requestPermission().then(permission => {
          if (permission === "granted") {
            new Notification("Bildirimler Aktif", { body: "Otomatik sensör bildirimleri alacaksınız." });
          }
        });
      }
    } else {
      addLog("Unsubscribed from automatic web notifications.");
    }
  };

  // currentData ve isSubscribed değişince ref'leri güncelle
  useEffect(() => { currentDataRef.current = currentData; }, [currentData]);
  useEffect(() => { isSubscribedRef.current = isSubscribed; }, [isSubscribed]);

  // Isıtıcı durum değişikliğini anlık bildir
  useEffect(() => {
    if (!currentData || !isSubscribed) return;

    const yeniDurum = currentData.isitici_karari;
    const eskiDurum = prevIsiticiRef.current;

    if (eskiDurum !== null && eskiDurum !== yeniDurum) {
      const title = yeniDurum === 1
        ? '🔥 Isıtıcı AÇILDI'
        : '❄️ Isıtıcı KAPANDI';
      const body = `Hava: ${parseFloat(currentData.hava_sic).toFixed(1)}°C | Nem: %${parseFloat(currentData.hava_nem).toFixed(1)} | Toprak: ${parseFloat(currentData.toprak_sic).toFixed(1)}°C`;

      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(title, { body });
      }
      addLog(`[Bildirim] ${title} — ${body}`);
    }

    prevIsiticiRef.current = yeniDurum;
  }, [currentData, isSubscribed]);

  // Periyodik özet bildirimi — her 60 saniyede bir (ref kullanır, her veri güncellemesinde iptal olmaz)
  useEffect(() => {
    if (!isSubscribed) return;
    const timer = setInterval(() => {
      const data = currentDataRef.current;
      if (!data) return;
      const isiticiDurum = data.isitici_karari === 1 ? 'AÇIK' : 'KAPALI';
      const body = `Hava: ${parseFloat(data.hava_sic).toFixed(1)}°C | Nem: %${parseFloat(data.hava_nem).toFixed(1)} | Toprak: ${parseFloat(data.toprak_sic).toFixed(1)}°C | Isıtıcı: ${isiticiDurum}`;
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification('⏱️ Periyodik Sensör Özeti', { body });
      }
      addLog(`[Periyodik Bildirim] ${body}`);
    }, 60000);
    return () => clearInterval(timer);
  }, [isSubscribed]);

  const handleAnalyze = async () => {
    const apiKey = import.meta.env.VITE_GEMINI_API_KEY;
    if (!apiKey) {
      alert("Lütfen web-app/.env dosyasına VITE_GEMINI_API_KEY ekleyin ve Vite sunucusunu yeniden başlatın.");
      return;
    }

    setIsAnalyzing(true);
    setAnalysisResult('Veriler analiz ediliyor, lütfen bekleyin...');

    try {
      const timeThreshold = Date.now() - analysisHours * 60 * 60 * 1000;
      const filteredData = historicalData.filter(d => d.time.getTime() >= timeThreshold);

      if (filteredData.length === 0) {
        setAnalysisResult(`Son ${analysisHours} saat içinde henüz veri toplanmadı.`);
        setIsAnalyzing(false);
        return;
      }

      const dataText = filteredData.map(d => `[${d.time.toLocaleTimeString()}] ${d.value}`).join('\n');
      const prompt = `Aşağıda IoT tarım sisteminden son ${analysisHours} saat içinde gelen sensör verileri bulunmaktadır. Bu verileri inceleyip ortamın bitkiler için durumu hakkında Türkçe kısa ve öz bir değerlendirme yap. ** gibi metin özelleştirmeleri kullanma.\n\nVeriler:\n${dataText} `;

      const ai = new GoogleGenAI({ apiKey });
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: prompt
      });

      setAnalysisResult(response.text);
    } catch (error) {
      console.error(error);
      setAnalysisResult(`Analiz sırasında hata oluştu: ${error.message}`);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const havaSicOptions = makeChartOptions('Hava Sıcaklığı', '#00ff73', '°C');
  const havaNemOptions = makeChartOptions('Hava Nemi', '#00cfff', '%');
  const toprakSicOptions = makeChartOptions('Toprak Sıcaklığı', '#ff9f1c', '°C');
  const energiWOptions = makeChartOptions('Enerji Tüketimi', '#c77dff', 'W');

  return (
    <div className="dashboard-container">
      <header className="header">
        <h1><Leaf color="#00ff73" size={40} /> IoT Tarım Yönetimi</h1>
        <div className={`status-badge status-badge--${connectStatus !== 'Connected' ? connectStatus.toLowerCase() :
            (lastDataTime && (Date.now() - lastDataTime.getTime()) < 30000) ? 'connected' : 'waiting'
          }`}>
          <div className={`status-dot ${connectStatus === 'Reconnecting' ? 'reconnecting' :
              connectStatus === 'Connected' && lastDataTime && (Date.now() - lastDataTime.getTime()) < 30000 ? 'connected' :
                connectStatus === 'Connected' ? 'waiting' :
                  'disconnected'
            }`}></div>
          {connectStatus === 'Reconnecting' && '🔄 Yeniden Bağlanıyor...'}
          {connectStatus === 'Error' && '🔴 Bağlantı Hatası'}
          {connectStatus === 'Disconnected' && '⚫ Bağlantı Yok'}
          {connectStatus === 'Connected' && lastDataTime && (Date.now() - lastDataTime.getTime()) < 30000 && '🟢 Sistem Aktif'}
          {connectStatus === 'Connected' && (!lastDataTime || (Date.now() - lastDataTime.getTime()) >= 30000) && '🟡 Bağlandı, Veri Bekleniyor'}
        </div>
      </header>

      <div className="grid-layout">

        {/* Sensor Data Card */}
        <div className="glass-card sensor-grid-card">
          <div className="card-header">
            <Thermometer />
            Hava Sıcaklığı
          </div>
          <div className="value-display">
            {currentData ? parseFloat(currentData.hava_sic).toFixed(1) : '---'}
            <span className="value-unit">°C</span>
          </div>
        </div>

        <div className="glass-card sensor-grid-card">
          <div className="card-header">
            <Droplets color="#00cfff" />
            Hava Nemi
          </div>
          <div className="value-display" style={{ textShadow: '0 0 20px rgba(0,207,255,0.3)', color: '#e0f8ff' }}>
            {currentData ? parseFloat(currentData.hava_nem).toFixed(1) : '---'}
            <span className="value-unit">%</span>
          </div>
        </div>

        <div className="glass-card sensor-grid-card">
          <div className="card-header">
            <Wind color="#ff9f1c" />
            Toprak Sıcaklığı
          </div>
          <div className="value-display" style={{ textShadow: '0 0 20px rgba(255,159,28,0.3)', color: '#fff3e0' }}>
            {currentData ? parseFloat(currentData.toprak_sic).toFixed(1) : '---'}
            <span className="value-unit">°C</span>
          </div>
        </div>

        {/* Plant Profile Card */}
        <div className="glass-card">
          <div className="card-header">
            <Settings />
            Bitki Profili
          </div>
          <div className="controls-group">
            <p style={{ fontSize: '0.85rem', opacity: 0.7, marginBottom: '0.75rem' }}>
              ESP32'ye gönderilecek bitki profilini seçin.
            </p>
            <div className="plant-buttons">
              {PLANT_OPTIONS.map(plant => (
                <button
                  key={plant.id}
                  onClick={() => handleSetPlant(plant.name)}
                  className={`plant-btn ${selectedPlant === plant.name ? 'plant-btn-active' : 'outline'}`}
                >
                  <span className="plant-emoji">{plant.emoji}</span>
                  {plant.name}
                </button>
              ))}
            </div>
            {selectedPlant && (
              <p className="plant-selected-label">
                ✓ Aktif profil: <strong>{selectedPlant}</strong>
              </p>
            )}
          </div>
        </div>

        {/* Notifications Card */}
        <div className="glass-card">
          <div className="card-header">
            <Bell />
            Bildirimler
          </div>
          <div className="notification-area">
            <p style={{ fontSize: '0.9rem', opacity: 0.8, marginBottom: '1rem' }}>
              Dakikada bir sensör verisini bildirim olarak almak için abone olun.
            </p>
            <button
              className={isSubscribed ? 'outline' : ''}
              onClick={handleToggleSubscription}
              style={{ width: '100%' }}
            >
              {isSubscribed ? 'Aboneliği İptal Et' : 'Abone Ol'}
            </button>
          </div>
        </div>

        {/* Extra info card */}
        {currentData && (
          <div className="glass-card">
            <div className="card-header">
              <Activity />
              Sistem Durumu
            </div>
            <div className="controls-group" style={{ gap: '0.75rem' }}>
              <div className="info-row">
                <span className="info-label">Bitki Türü</span>
                <span className="info-value">{currentData.bitki_turu ?? '—'}</span>
              </div>
              <div className="info-row">
                <span className="info-label">Isıtıcı</span>
                <span className={`info-value badge ${currentData.isitici_karari === 1 ? 'badge-on' : 'badge-off'}`}>
                  {currentData.isitici_karari === 1 ? '🔥 AÇIK' : '❄️ KAPALI'}
                </span>
              </div>

              <div className="info-row">
                <span className="info-label">Enerji Tüketimi</span>
                <span className="info-value energy-value">
                  {currentData.enerji_W !== undefined ? `${parseFloat(currentData.enerji_W).toFixed(2)} W` : '—'}
                </span>
              </div>
            </div>
          </div>
        )}
        {!currentData && (
          <div className="glass-card">
            <div className="card-header">
              <Activity />
              Sistem Durumu
            </div>
            <div style={{ opacity: 0.5, textAlign: 'center', marginTop: '2rem', fontSize: '0.95rem' }}>
              Veri bekleniyor...
            </div>
          </div>
        )}

        {/* Chart 1 — Hava Sıcaklık */}
        <div className="glass-card full-width">
          <div className="card-header" style={{ color: '#00ff73' }}>
            <Thermometer />
            Hava Sıcaklığı Grafiği
          </div>
          <div className="chart-container">
            <Line options={havaSicOptions} data={havaSicChart} />
          </div>
        </div>

        {/* Chart 2 — Hava Nem */}
        <div className="glass-card full-width">
          <div className="card-header" style={{ color: '#00cfff' }}>
            <Droplets color="#00cfff" />
            Hava Nemi Grafiği
          </div>
          <div className="chart-container">
            <Line options={havaNemOptions} data={havaNemChart} />
          </div>
        </div>

        {/* Chart 3 — Toprak Sıcaklık */}
        <div className="glass-card full-width">
          <div className="card-header" style={{ color: '#ff9f1c' }}>
            <Wind color="#ff9f1c" />
            Toprak Sıcaklığı Grafiği
          </div>
          <div className="chart-container">
            <Line options={toprakSicOptions} data={toprakSicChart} />
          </div>
        </div>

        {/* Chart 4 — Enerji Tüketimi */}
        <div className="glass-card full-width">
          <div className="card-header" style={{ color: '#c77dff' }}>
            <Activity color="#c77dff" />
            Enerji Tüketimi Grafiği
          </div>
          <div className="chart-container">
            <Line options={energiWOptions} data={energiWChart} />
          </div>
          <div className="energy-summary-bar">
            <div className="energy-summary-item">
              <span className="energy-summary-label">Anlık Tüketim</span>
              <span className="energy-summary-value" style={{ color: '#c77dff' }}>
                {currentData?.enerji_W !== undefined ? `${parseFloat(currentData.enerji_W).toFixed(2)} W` : '—'}
              </span>
            </div>
            <div className="energy-summary-divider" />
            <div className="energy-summary-item">
              <span className="energy-summary-label">Sistem Başladığından Beri Toplam</span>
              <span className="energy-summary-value energy-total">
                {totalEnerji.toFixed(2)} W
              </span>
            </div>
            <div className="energy-summary-divider" />
            <div className="energy-summary-item">
              <span className="energy-summary-label">Kayıt Sayısı</span>
              <span className="energy-summary-value" style={{ color: '#c5c6c7' }}>
                {historicalData.length} örnek
              </span>
            </div>
          </div>
        </div>

        {/* AI Analysis Card */}
        <div className="glass-card full-width">
          <div className="card-header">
            <BrainCircuit />
            Yapay Zeka Sensör Analizi
          </div>
          <div className="controls-group" style={{ flexDirection: 'row', alignItems: 'center', gap: '1rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
            <label style={{ whiteSpace: 'nowrap' }}>Son</label>
            <input
              type="number"
              min="0.1"
              step="0.1"
              value={analysisHours}
              onChange={e => setAnalysisHours(parseFloat(e.target.value) || 1)}
              style={{ width: '80px', flex: 'none' }}
            />
            <label style={{ whiteSpace: 'nowrap' }}>saatlik veriyi analiz et</label>
            <button onClick={handleAnalyze} disabled={isAnalyzing} style={{ marginLeft: 'auto' }}>
              {isAnalyzing ? 'Analiz Ediliyor...' : 'Analiz Et'}
            </button>
          </div>
          <div className="ai-result-container" style={{ background: 'rgba(0,0,0,0.3)', padding: '1rem', borderRadius: '8px', minHeight: '100px', whiteSpace: 'pre-line' }}>
            {analysisResult || 'Henüz analiz yapılmadı. Yorum almak için "Analiz Et" butonuna tıklayın.'}
          </div>
        </div>

        {/* CSV Export Card */}
        <div className="glass-card full-width">
          <div className="card-header">
            <Radio />
            Veri Kaydı (CSV)
          </div>
          <div className="csv-bar">
            <div className="csv-info">
              <span className="csv-count">{historicalData.length}</span>
              <span className="csv-label">kayıt mevcut (sayfa yenilenince korunur)</span>
            </div>
            <div className="csv-actions">
              <button onClick={downloadCSV} disabled={historicalData.length === 0}>
                ⬇ CSV İndir
              </button>
              <button className="outline" onClick={clearHistory} disabled={historicalData.length === 0}>
                🗑 Temizle
              </button>
            </div>
          </div>
        </div>

        {/* System Logs Card */}
        <div className="glass-card full-width">
          <div className="card-header">
            <Radio />
            Sistem Kayıtları (MQTT Logs)
          </div>
          <div className="logs-container">
            {logs.map((log, index) => (
              <div key={index} className="log-entry">
                <span className="log-time">[{log.time}]</span>
                <span className="log-msg">{log.msg}</span>
              </div>
            ))}
            {logs.length === 0 && <div style={{ opacity: 0.5 }}>Henüz kayıt yok...</div>}
          </div>
        </div>

      </div>
    </div>
  );
}

export default App;
