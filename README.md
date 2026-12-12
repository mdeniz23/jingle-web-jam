# Aurora-26 · Eve Dönüş Operasyonu 🎄🚀

> **Jingle Web Jam ❄️ — Mission: Home for Christmas** için hazırladığımız tarayıcı oyunu.

24 Aralık 2026, 22:00 UTC. Aurora-26 istasyonunda güç dağıtımı, yaşam destek ve yönelim sistemleri arızalandı ve otomatik kalkış izni kilitlendi. Dört astronotun Noel sabahı 06:00'da evde olması gerekiyor. Dönüş yolculuğu 120 dakika sürdüğü için onarım ve ayrılış için **360 simülasyon dakikası** var.

Oyun **tek başına** ya da **4 bilgisayara kadar ekip hâlinde** oynanır. Her oyuncu mürettebattan birini (Komutan Ada, Deniz, Dr. Elif, Pilot Mert) yönetir ve odaya katıldığı anda istasyonun ortasında ışınlanarak belirir. Astronotlar adım adım yürür, dururken nefes alıp verir. İstasyonda dolaşıp modüllere girer, sensörlere bakıp arızayı teşhis eder, micro-botlara görev atar ve onarım prosedürünü (bulmacayı) çözersiniz. Her onarım **dönüş kapsülünün üzerinde görünür**: açık kapak kapanır, O₂ sızıntısı durur, burun ve kanat düzelir, uyarı ışığı yeşile döner.

## Hızlı başlangıç

Node.js 18+ gerekir. Derleme adımı yok: düz HTML + CSS + JavaScript (ES modules).

```bash
git clone https://github.com/mdeniz23/jingle-web-jam.git
cd jingle-web-jam
npm install          # ilk sefer (yalnız "ws" paketi)
npm start            # oyunu açar ve ekrana diğer bilgisayarların adresini yazar
npm test             # simülasyon kuralları testleri
```

`npm start` çıktısı:

```
  Bu bilgisayar:          http://localhost:5173/
  Diğer bilgisayarlar:    http://192.168.1.23:5173/
```

Yeni bir sürüm yayınlarken `index.html` ve `js/*.js` içindeki `?v=12` sayısını artırın; yoksa daha önce siteyi açanların tarayıcısı eski dosyaları önbellekten kullanır.

`index.html`'e çift tıklamak çalışmaz (tarayıcı ES modüllerini dosyadan yüklemez); oyunu her zaman bir sunucudan açın.

## Ekranlar

1. **Ana ekran:** *Oda Kur*, *Odaya Katıl*, *Nasıl Oynanır?* ve müzik düğmesi. Oda kurarken ve katılırken yalnız bir **ad** sorulur; hesap, şifre ya da kayıt yoktur (yarışma kuralı).
2. **Lobi:** oda kodu, katılma adresi ve QR. Dört mürettebat yuvası var; katılan her oyuncunun yuvası adıyla dolar ve **✓** alır. Görevi yalnız odayı kuran başlatır.
3. **Hikâye:** başlatınca herkeste aynı anda daktilo efektiyle kısa bir tanıtım yazısı akar; odayı kuran *Atla* diyebilir. Bitince süre işlemeye başlar.
4. **Oyun:** ekranda yalnız görev ilerlemesi ve kalan süre görünür. Görev paneli ilerleme düğmesiyle ya da `G` ile açılır, oda kodu ve QR (geç katılanlar için) `L` ile yeniden gösterilir, `P` duraklatır (yalnız odayı kuran).

## Çok oyunculu: diğer bilgisayarlar nasıl bağlanır?

**Ev sahibi** bilgisayar (sunumda projektöre bağlı olan) simülasyonu çalıştırır, diğerleri ona bağlanır. Oyun nereden açıldığına göre bağlantı yolunu kendisi seçer:

| Oyun nereden açıldı | Bağlantı | Ne gerekir |
|---|---|---|
| `npm start` (yerel sunucu) | **WebSocket**, sunucu üzerinden | Herkes aynı Wi-Fi'da veya aynı telefon hotspot'unda. İnternet gerekmez. **Sunumda önerilen yol.** |
| GitHub Pages (https://mdeniz23.github.io/jingle-web-jam/) | **İnternet**: ücretsiz, hesapsız herkese açık MQTT aracısı (HiveMQ, yedekleri shiftr.io ve EMQX) | İnternet. Farklı ağlardaki bilgisayarlar ve telefonlar katılabilir. Oda kodu konu adıdır; oyun verisi dışında bir şey gönderilmez. |
| Herhangi biri + `?yerel` | BroadcastChannel | Yalnız aynı tarayıcının sekmeleri (tek bilgisayarda test). |

Claude'daki önizleme sayfası tarayıcı kısıtlamaları yüzünden oda açamaz; orası yalnız tek oyunculu önizleme içindir.

Adımlar:

1. Ev sahibi oyunu açar → **Oda aç**. Ekranda 4 harfli kod (ör. `ZFTX`), katılma adresi ve QR kod çıkar.
2. Diğer bilgisayarlar ya da telefonlar o adresi açar, kodu girip **Katıl**'a basar veya QR'ı okutur.
3. Her katılan sıradaki rolü alır (Deniz → Dr. Elif → Pilot Mert) ve **ortada belirir**. En fazla 4 kişi.
4. Ev sahibi **Görevi başlat** dediğinde süre işlemeye başlar. Geç katılan da ortada belirir.
5. Herkes kendi astronotunu yürütür; onarım planları, taramalar, şarj ve kalkış kararları ev sahibine gider, orada doğrulanıp herkese yayınlanır.

| Konu | Davranış |
|---|---|
| Simülasyon saati | Yalnız ev sahibinde ilerler, saniyede 4 kez herkese gönderilir |
| Konumlar | Her oyuncu kendi konumunu saniyede 15 kez gönderir, diğerleri yumuşatılarak çizilir |
| Pencere açıkken | Tek oyunculuda süre durur; ekip oyununda akmaya devam eder (ekip baskısı) |
| Duraklat / hızlandır / sıfırla | Yalnız ev sahibi |
| Bağlantı kopması | Ses vermeyen oyuncu istasyondan düşer; yeniden katılınca ortada belirir |

### Sunum günü kontrol listesi

1. Sunum bilgisayarında `npm start`. macOS "node gelen bağlantıları kabul etsin mi?" diye sorarsa **İzin Ver**.
2. Ekibin tüm cihazları **aynı ağa** bağlansın. Yarışma Wi-Fi'ı cihazları birbirinden yalıtabilir, en garantisi sunum bilgisayarını bir **telefon hotspot'una** bağlayıp diğerlerini de oraya bağlamak.
3. Sunum bilgisayarı tarayıcıda `http://localhost:5173` → **Oda aç**. Lobideki adres ve QR otomatik olarak ağ adresini (`http://192.168…:5173`) gösterir.
4. Diğerleri QR'ı okutur ya da adresi yazar → kodu girer → ortada belirir.
5. Prova: sunumdan önce aynı düzenle bir kez deneyin. B planı: **Tek başına** modu.

## Nasıl oynanır

| Eylem | Kontrol |
|---|---|
| Yürü | `W A S D` / ok tuşları |
| Modül / kapsül ile etkileşim | Yaklaş ve `E` |
| Pencereyi kapat | `Esc` |
| Görev paneli (ilerleme ve kalan görevler) | Haritanın üstündeki ilerleme düğmesi ya da `G` |
| Duraklat / hızlandır ×4 | `P` / `F` (yalnız odayı kuran) |
| Oda kodu ve QR | `L` |

Pencere açıkken simülasyon saati durur. Karar verirken zaman akmaz, ama kararın kendisi (tarama, onarım, şarj) simülasyon dakikası harcar.

### Görev akışı

1. **Teşhis:** Modüle gir, sensör tablosuna bak. İstersen **Tara** (SCOUT, 10 dk, 5 birim): gereken parçalar yazılır.
2. **Plan:** robot seç → yedek parça seç → onarım prosedürünü çöz. Plan, kurallara uyana kadar **"Görevi başlat"** pasif kalır ve ilk engel tek satırda yazılır. Güç ve yaşam destek görevlerinde robot ve parçalar hazırdır. Batarya yetersizse ilgili görevde şarj düğmesi görünür.
3. **Uygulama:** Robot modüle uçar ve onarım arka planda sürer. Botlar **paralel** çalışabilir; strateji burada devreye girer.
4. **Kalkış:** Üç modül onarılınca kapsülde SCOUT **son doğrulamayı** yapar. Kapsül şarjı %100 ve O₂ ≥ %20 olduğunda kalkış izni verilir.

### Modüller ve bulmacalar

| Modül | Robot | Süre / Batarya | Parçalar | Prosedür | Kapsülde görünen |
|---|---|---|---|---|---|
| Güç Dağıtım | SPARK | 40 dk / 25 | Sigorta + Kablo | **Devre kartı:** Altı parçayla sağdaki üç çıkışı besle. Açık uç bırakma ve arızalı laboratuvara enerji verme. İletişim veya Noel ışıkları için üçüncü üçlü bağlantıyı kullan. Devre yanlışsa onarım başlamaz. Robot ve parçalar bu görevde hazır gelir. | Açık kapak kapanır |
| Yaşam Destek | PATCH | 45 dk / 30 | Conta + Valf | **O₂ dolumu** · Önce buzları basılı tutup erit. Hortumu bir tüpe sürükle veya tüpe dokun. Vanayı basılı tutup ibre yeşile gelince bırak. Üç tüpü de doldur ve ✓ düğmesine bas. | Gaz sızıntısı durur |
| Yönelim | SCOUT | 35 dk / 20 | Jiroskop | **Yıldız izleyici:** pitch/yaw/roll ile Polaris'e hizala (±2°). **Güce bağımlı.** | Burun ve kanat onarılır, duman biter |
| Kapsül | SCOUT | 15 dk / 10 | — | Son doğrulama + kalkış kontrol listesi | Uyarı ışığı yeşile döner |

### Simülasyon kuralları (`js/data.js`)

| Kaynak | Başlangıç | Değişim |
|---|---:|---|
| O₂ rezervi | %68 | arızalıyken −0,20 %/dk (≈340 dk'da biter), onarılınca −0,04 %/dk |
| İstasyon enerjisi | %45 | güç arızalıyken −0,12 %/dk; onarılınca güneş panelleri +0,06 %/dk |
| Kapsül şarjı | %40 | güç onarıldıysa ve kapsül hattı açıksa +1 %/dk |
| Bot şarjı | — | +25 birim, −%8 enerji, 15 dk |
| Stok | Sigorta 2 · Kablo 2 · **Conta 1** · Valf 2 · **Jiroskop 1** | Yanlış/eksik parça → onarım başarısız, parça harcanır. Hâlâ gereken bir parçanın **sonuncusu** kurtarılıp stoka döner (süre, batarya ve puan kaybı kalır) |

Kaybetme koşulları: O₂ %0 · enerji %0 · saat 04:00 UTC (pencere kapandı).
Kazanma: tüm kalkış koşulları yeşil + kalkış izni.

**NOVA** sıradaki adımı tek kısa cümleyle önerir (örneğin "Önce gücü onar."). Kararı her zaman kullanıcı verir.

## Değerlendirme kriterleriyle eşleşme

| Kriter | Projede karşılığı |
|---|---|
| Problem çözümü ve strateji (%25) | Sensörlerden teşhis, parça seçimi, bağımlılık (güç → yönelim), paralel bot planlama, enerji/şarj ödünleşimi, NOVA önceliklendirmesi |
| UX / UI (%25) | Tek ekranda harita + HUD + kalkış kontrol listesi; her geçersiz işlem nedeniyle açıklanır; klavye ve fare; görünür odak; `prefers-reduced-motion` desteği |
| Özgünlük (%15) | 4 bilgisayara kadar sunucusuz ekip oyunu (QR ile katıl, ortada belir); onarımlar kapsülün görüntüsünü adım adım değiştirir; aile mesajları güç planındaki bir seçime bağlı |
| Teknik işlevsellik (%15) | Arayüzden bağımsız saf simülasyon motoru (`engine.js`), `node --test` ile 15 test, sıfırlama, sabit adımlı zaman |
| Noel ve uzay teması (%10) | Kar, girlanda, Noel ışıkları hattı, aile mesajları, Dünya'ya dönüş finali |
| Sunum (%10) | Aşağıdaki 5 dakikalık akış |

## Proje yapısı

```
index.html            # tek sayfa, login yok, doğrudan görev ekranı
css/style.css         # tema, HUD, harita katmanları, bulmacalar
js/data.js            # senaryo: tüm sayılar, sensörler, mürettebat
js/engine.js          # simülasyon motoru: advance(), kurallar, doğrulama, NOVA
js/world.js           # yürünebilir alanlar ve oyuncu hareketi
js/puzzles.js         # devre kartı, buz çözme ve O₂ dolumu, yıldız izleyici
js/main.js            # arayüz, oyun döngüsü, oturum (solo / ev sahibi / katılımcı), final
js/net.js             # bağlantı katmanı: yerel sunucu (WebSocket), internet (MQTT), BroadcastChannel
js/vendor/            # mqtt.js, qrcode-generator (CDN'siz çalışsın diye repoda)
assets/station.png    # harita (görseldeki astronotlar, logo ve saat silinmiş)
assets/astronaut.png  # oyuncu sprite'ı (haritadan kesildi)
assets/astronaut_walk.png # 8 kareli sprite sheet: 0-3 yürüme, 4-7 bekleme/nefes (oyuncular kask rengiyle ayrılır)
assets/fix_*.png      # kapsül onarım katmanları
tools/build_assets.py # onarım katmanlarını üretir
tools/extract_npcs.py # görseldeki astronotları keser, yerlerini zeminle doldurur
tools/remove_mert.py  # konsol önündeki astronotu siler
tools/build_walk.py   # tek sprite'tan yürüme + nefes alma animasyonu üretir
tests/engine.test.js  # simülasyon testleri
.github/workflows/pages.yml  # main'e push → test → GitHub Pages
```

> Haritanın şimdiki hali ekran görüntüsünden kesildi (1160×665). Orijinal yüksek çözünürlüklü görsel `assets/station.png` yerine konursa `world.js` ve `data.js` içindeki koordinatlar aynı oranla ölçeklenmeli. Daha kolay yol, yeni görseli 1160×665'e küçültmek.

### Animasyon kareleri

| Kare | Yürüme (mesafeye bağlı, ~11 px'te bir) | Kare | Bekleme (zamana bağlı, ~2,4 sn döngü) |
|---|---|---|---|
| 0 | Adım A: sağ ayak önde | 4 | Dik duruş, ayaklar yan yana · nefes verilmiş (0,8 sn) |
| 1 | Geçiş: ayaklar yan yana, gövde +1 px | 5 | Nefes alıyor: gövde +1 px (0,45 sn) |
| 2 | Adım B: sol ayak önde | 6 | Nefes dolu: gövde +1, kask +2 px (0,7 sn) |
| 3 | Geçiş | 7 | Nefes veriyor: gövde +1 px (0,45 sn) |

Bekleme karelerinde hiçbir ayak önde değildir: tek bir bacak alınıp aynalanır, simetrik bir duruş elde edilir.

Yeni bir karakter eklemek için: `python3 tools/build_walk.py sprite.png cikti.png KALCA_Y BACAK_MERKEZ_X BOYUN_Y [--durus sol|sag] [--yakin PX]`.
Oyuncu için kullanılan değerler: `55 29 32 --durus sag --yakin 3`.

## Ekip ve GitHub akışı (3 kişi)

| Kişi | Alan | Branch |
|---|---|---|
| 1 | Simülasyon ve veri: `engine.js`, `data.js`, testler, denge | `feat/engine` |
| 2 | Arayüz ve erişilebilirlik: HUD, pencereler, mobil, ses | `feat/ui` |
| 3 | Tema, hikâye, final, sunum: puzzles, animasyonlar, aile mesajları | `feat/story` |

- `main` her zaman çalışır durumda kalır; her iş bir branch + PR ile gelir.
- PR açmadan önce `npm test` çalıştırılır.
- `main`'e merge edildiğinde GitHub Actions testleri koşar ve siteyi **GitHub Pages**'e yayınlar. (Repo → Settings → Pages → Source: *GitHub Actions*.)

## Yol haritası

- [ ] Rastgele olay: 120. dakikada güneş fırtınası (iletişim kesilir, NOVA yeni öncelik önerir)
- [ ] Alternatif plan karşılaştırması: aynı arıza için iki planın süre/enerji/parça tablosu
- [ ] Ses: alarm, onarım tamamlandı, kalkış geri sayımı (sessiz mod düğmesiyle)
- [ ] Mobil için ekran üstü yön tuşları
- [ ] Zorluk seviyeleri (`SIM.RATE`, başlangıç O₂/enerji)
- [ ] Kalkış anında haritada kapsülün yükselme animasyonu

## 5 dakikalık sunum akışı

1. **(0:00–0:40) Problem:** 22:00 UTC, üç arıza, 360 dakika, kilitli kalkış izni.
2. **(0:40–1:10) Ekibi çağır:** projektörde **Oda aç** → kod ve QR. Takım arkadaşları (isterse jüri) katılır, astronotlar ortada belirir.
3. **(1:10–3:45) Canlı demo:** NOVA önerisi → Deniz devre kartını döşer ve 12 kW kararını verir (iletişim mi Noel ışıkları mı?) → Elif aynı anda O₂ tüplerini çözüp doldurur → yanlış robot/parça uyarısı → paralel botlar → yönelim bağımlılığı → kapsül adım adım düzelir → aile mesajları gelir → kalkış.
4. **(3:45–4:30) Teknik:** saf simülasyon motoru ve testler, sunucusuz çok oyunculu (ev sahibi doğrular, herkese yayınlar), erişilebilirlik.
5. **(4:30–5:00) Final:** "Mürettebat Noel sabahı evde!" ekranı.
