# Aurora-26 · Eve Dönüş Operasyonu 🎄🚀

**Sürüm v5 (5.0.0)**

Wi-Fi davet bağlantıları artık doğrudan ev sahibinin yerel sunucusuna bağlanır. Katılım hataları oda kodunun yanında gösterilir.

> **Jingle Web Jam ❄️ — Mission: Home for Christmas** için hazırladığımız tarayıcı oyunu.

24 Aralık 2026, 22:00 UTC. Aurora-26 istasyonunda güç dağıtımı, yaşam destek ve yönelim sistemleri arızalandı ve otomatik kalkış izni kilitlendi. Dört astronotun Noel sabahı 06:00'da evde olması gerekiyor. Dönüş yolculuğu 120 dakika sürdüğü için onarım ve ayrılış için **360 simülasyon dakikası** var.

Oyun **tek başına** ya da **4 bilgisayara kadar ekip hâlinde** oynanır. Her oyuncu mürettebattan birini (Komutan Ada, Deniz, Dr. Elif, Pilot Mert) yönetir ve odaya katıldığı anda istasyonun merkezinde ışınlanarak belirir. Astronotlar adım adım yürür, dururken nefes alıp verir. İstasyonda dolaşıp modüllere girer, depodan aldığınız parçaları kullanarak görevleri çözersiniz. Her onarım **dönüş kapsülünün üzerinde görünür**: açık kapak kapanır, O₂ sızıntısı durur, burun ve kanat düzelir, uyarı ışığı yeşile döner.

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

Yeni bir sürüm yayınlarken `index.html` ve `js/*.js` içindeki `?v=37` sayısını artırın; yoksa daha önce siteyi açanların tarayıcısı eski dosyaları önbellekten kullanır.

`index.html`'e çift tıklamak çalışmaz (tarayıcı ES modüllerini dosyadan yüklemez); oyunu her zaman bir sunucudan açın.

## Ekranlar

1. **Ana ekran:** *Oda Kur*, *Odaya Katıl*, *Nasıl Oynanır?* ve müzik düğmesi. Oda kurarken ve katılırken yalnız bir **ad** sorulur; hesap, şifre ya da kayıt yoktur (yarışma kuralı).
2. **Lobi:** oda kodu, katılma adresi ve QR. Dört mürettebat yuvası var; katılan her oyuncunun yuvası adıyla dolar ve **✓** alır. Görevi yalnız odayı kuran başlatır.
3. **Hikâye:** başlatınca herkeste aynı anda daktilo efektiyle kısa bir tanıtım yazısı akar; odayı kuran *Atla* diyebilir. Bitince süre işlemeye başlar.
4. **Depo** · Aşağı yürüyerek depoya gir. Simgeli rafa yaklaşıp **E** tuşuna bas. Sol üstte sigorta için kartları eşleştir, sol altta kablo için kutuları it. Sağ üstte conta cıvatalarını çapraz sırayla sık, sağ altta valfi 17 bara ayarla. Alt ortada jiroskop halkalarını hizala. Parçayı **Al** ile çantana koy. Yanlış parçayı kendi rafında **Bırak** ile iade et. İstasyona yukarı yürüyerek dön.
5. **Oyun** · Görev ilerlemesi ve kalan süre haritanın üstünde görünür. Her iki modda da başlangıç süresi oyuncu sayısına bağlıdır. Tek oyuncu 09:00, iki oyuncu 07:00, üç oyuncu 06:00, dört oyuncu 05:00 ile başlar. Tur içinde katılım ve ayrılmalar süreyi değiştirmez. Son dakikada kırmızıya döner ve müzik hızlanır. Ana menüdeki hoparlör veya oyundaki ses düğmesi hem müziği hem efektleri açıp kapatır. Görev sayacına basarak kalan işleri, oda koduna basarak davet bağlantısını açabilirsin.

## Çok oyunculu: diğer bilgisayarlar nasıl bağlanır?

**Ev sahibi** bilgisayar (sunumda projektöre bağlı olan) simülasyonu çalıştırır, diğerleri ona bağlanır. Oyun nereden açıldığına göre bağlantı yolunu kendisi seçer:

| Oyun nereden açıldı | Bağlantı | Ne gerekir |
|---|---|---|
| `npm start` (yerel sunucu) | **WebSocket**, sunucu üzerinden | Herkes aynı Wi-Fi'da veya aynı telefon hotspot'unda. İnternet gerekmez. **Sunumda önerilen yol.** |
| GitHub Pages (https://mdeniz23.github.io/jingle-web-jam/) | **İnternet**: ücretsiz, hesapsız herkese açık MQTT aracısı (HiveMQ, yedekleri shiftr.io ve EMQX) | İnternet. Farklı ağlardaki bilgisayarlar ve telefonlar katılabilir. Oda kodu konu adıdır; oyun verisi dışında bir şey gönderilmez. |
| Herhangi biri + `?yerel` | BroadcastChannel | Yalnız aynı tarayıcının sekmeleri (tek bilgisayarda test). |

Claude'daki önizleme sayfası tarayıcı kısıtlamaları yüzünden oda açamaz; orası yalnız tek oyunculu önizleme içindir.

Adımlar:

1. Ev sahibi oyunu açar → **Oda kur**. Ekranda 4 harfli kod (ör. `ZFTX`), katılma adresi ve QR kod çıkar.
2. Diğer bilgisayarlar ya da telefonlar o adresi açar, kodu girip **Katıl**'a basar veya QR'ı okutur.
3. Her katılan sıradaki rolü alır (Deniz → Dr. Elif → Pilot Mert) ve **ortada belirir**. En fazla 4 kişi.
4. Ev sahibi **Görevi başlat** dediğinde süre işlemeye başlar. Geç katılan da ortada belirir.
5. Herkes kendi astronotunu yürütür; onarım planları, parça alışverişi ve kalkış kararları ev sahibine gider, orada doğrulanıp herkese yayınlanır.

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
3. Sunum bilgisayarı tarayıcıda `http://localhost:5173` → **Oda kur**. Lobideki adres ve QR otomatik olarak ağ adresini (`http://192.168…:5173`) gösterir.
4. Diğerleri QR'ı okutur ya da adresi yazar → kodu girer → ortada belirir.
5. Prova: sunumdan önce aynı düzenle bir kez deneyin. B planı: **Tek başına** modu.

## Nasıl oynanır

| Eylem | Kontrol |
|---|---|
| Yürü | `W A S D` / ok tuşları |
| Modül / kapsül ile etkileşim | Yaklaş ve `E` |
| Pencereyi kapat | `Esc` |
| Görev paneli (ilerleme ve kalan görevler) | Sağ üstteki düğme |
| Duraklat / hızlandır ×4 | Üst bardaki düğmeler |

Tek oyunculu oyunda görev penceresi açıkken genel sayaç durur. Çok oyunculu oyunda sayaç işlemeye devam eder. Onarımlar ve son kontrol tamamlanınca bekleme süresi eklenmez.

### Görev akışı

1. **Depo** · Pano görev gereksinimlerini, Envanter ise çantandaki ve depodaki parçaları gösterir. Çantana iki farklı parça sığar. Ayrılan oyuncunun parçaları depoya döner.
2. **Onarım** · Yalnızca kendi çantandaki doğru parçalarla onarım başlatabilirsin.
3. **Java konsolu** · Üç onarımdan sonra kapsülde E ile konsolu aç. Hello World yazdıran Java satırını gir. Üç ipucu var. Konsol yalnızca komutun biçimini doğrular.
4. **Son kontrol** · Ekip ekranı herkeste açılır. Komutan kodu girer, mühendis akımı, doktor basıncı ve pilot rotayı ayarlar. Ekranı kapatırsan Son kontrol düğmesiyle geri dön.
5. **Kalkış** · Her oyuncu kendi panelini tamamlayınca kalkışa geç. Tek oyunculu oyunda yalnızca komutanın paneli açılır.
6. **Eve dönüş:** Paraşütle Dünya'ya süzülürken yanan parçalardan kaç (← →); roket arkada dağlara düşer. Sonra kısa parkuru koşup (← → koş, ↑ zıpla) eve gir. Ekip birbirini görür, kapıda en çok 45 saniye beklenir. **Atla** ile geçilebilir.

### Kişisel görev tekrarı

Zafer veya başarısızlık sahnesinden sonra bu cihazda oynadığın görevler 4× hızla gösterilir. Hızı değiştirebilir, duraklatabilir, zaman çubuğuyla ileri geri sarabilir veya sonuçlara geçebilirsin. Sonuç ekranındaki **Tekrarı izle** düğmesi aynı kaydı yeniden açar.

Yalnızca etkileşim kurduğun görev pencereleri ve son kontroldeki kendi panelin kayda girer. Kayıt sunucuya gönderilmez. Beklemeler kısaltılır ve uzun oyunlarda bellek kullanımını sınırlamak için kareler seyreltilir. Yeni oyun veya sayfa yenileme kaydı temizler.

### Kısa ve uzun görev

Odayı kuran lobide, tek oyuncu başlarken seçer. **Kısa** modda depodan parçaları al, üç modülü onar, Java konsolunu ve ekiple son kontrolü tamamla, ardından kapsülden kalkış yap. **Uzun** görevde şunlar eklenir:

| Bölüm | Ne yapılır |
|---|---|
| Uzay yürüyüşü | Güç onarılınca sol alttaki hava kilidi açılır. Oksijen hortumunu kaska tak, dışarı süzül. Hortum astronotu kapağa bağlar. Üç dış onarım üç kişi tarafından aynı anda yapılabilir. |
| Gövde çatlağı | Hava kaçıran çatlağı kaynak makinesiyle kapat. |
| Güneş paneli | Kırık hücreleri söküp yenisini tak, kopuk kabloları renk ve işaretine göre bağla. |
| Anten | Frekans ve güç kaydırıcılarıyla dalgayı eşle (3 kanal). |
| Kapsül kilitleri | Dış onarımları bitirince kapsülü tutan üç kolu birlikte çekin. Kilitler açılınca son kontrole geçilebilir. Tek oyuncuda kollar daha uzun süre çekili kalır. |
| Ani arızalar | Yangın, gövde deliği, sigorta. Yetişilmezse enerji, O₂ ya da kapsül şarjı düşer. |
| Güneş fırtınası | 20 saniyede herkes O₂ odasına. Geç kalan olursa onarılmış bir modül bozulur (yeni parça istemez). |
| Kalkış | Güç ve Yönelim odalarındaki iki şalter birlikte çekilir, 8 saniyelik geri sayım başlar. |

Sayılar `js/data.js` sonundaki `MODES`, `HOLD`, `EVENTS` ve `STORM` içindedir.

### Modüller ve bulmacalar

| Modül | Parçalar | Prosedür | Kapsülde görünen |
|---|---|---|---|
| Güç Dağıtım | Sigorta + Kablo | **Devre kartı:** Altı parçayla sağdaki üç çıkışı besle. Açık uç bırakma ve arızalı laboratuvara enerji verme. İletişim veya Noel ışıkları için üçüncü üçlü bağlantıyı kullan. Devreyi tamamlayınca E tuşuna art arda basarak şalteri doldur. | Açık kapak kapanır |
| Yaşam Destek | Conta + Valf | **O₂ dolumu** · Önce buzları basılı tutup erit. Hortumu bir tüpe sürükle veya tüpe dokun. Vanayı basılı tutup ibre yeşile gelince bırak. Üç tüpü de doldur ve ✓ düğmesine bas. | Gaz sızıntısı durur |
| Yönelim | Jiroskop | Fareyle Dünya’yı bul, A/D veya ←/→ ile gemiyi ±6° içinde 4 saniye tut. Güç onarımından bağımsızdır. | Burun ve kanat onarılır, duman biter |
| Kapsül | — | Java konsolu ve ortak ekip kontrolü | Uyarı ışığı yeşile döner |

### Simülasyon kuralları (`js/data.js`)

| Kaynak | Başlangıç | Değişim |
|---|---:|---|
| O₂ rezervi | %68 | arızalıyken −0,20 %/dk (≈340 dk'da biter), onarılınca −0,04 %/dk |
| İstasyon enerjisi | %45 | güç arızalıyken −0,12 %/dk; onarılınca güneş panelleri +0,06 %/dk |
| Kapsül şarjı | %40 | Güç görevi tamamlandığında %100 olur |
| Depodan alınan stok | Her parçadan bir adet | Bir parça aynı anda yalnızca bir oyuncuda olabilir. Onarım başladığında kullanılan parçalar çantadan çıkar ve tekrar alınamaz. |

Kaybetme koşulları: O₂ %0 · enerji %0 · saat 04:00 UTC (pencere kapandı).
Kazanma: tüm kalkış koşulları yeşil + kalkış izni.

**NOVA** sıradaki adımı tek kısa cümleyle önerir (örneğin "Önce gücü onar."). Kararı her zaman kullanıcı verir.

## Değerlendirme kriterleriyle eşleşme

| Kriter | Projede karşılığı |
|---|---|
| Problem çözümü ve strateji (%25) | Sensörlerden teşhis, parça seçimi, paralel onarım, enerji/şarj ödünleşimi, NOVA önceliklendirmesi |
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
js/landing.js         # paraşütle iniş ve eve giden parkur
assets/land_*         # iniş ve parkur görselleri
js/capsule.js         # Java konsolu ve ortak son kontrol
js/racks.js           # depo rafları için bulmacalar
js/puzzles.js         # devre kartı, buz çözme ve O₂ dolumu, jiroskop
js/field.js           # dış görevlerin ve ani arızaların kısa oyunları
js/main.js            # arayüz, oyun döngüsü, oturum (solo / ev sahibi / katılımcı), final
js/net.js             # bağlantı katmanı: yerel sunucu (WebSocket), internet (MQTT), BroadcastChannel
js/vendor/            # mqtt.js, qrcode-generator (CDN'siz çalışsın diye repoda)
assets/outside.jpg    # uzaydan istasyon; hasarlı yerler break_*.png ile üstüne biner
assets/space_*.png    # dış onarım parçaları (hücre, plaka, kaynak, hortum ucu)
assets/station.png    # harita (görseldeki astronotlar, logo ve saat silinmiş)
assets/astronaut.png  # oyuncu sprite'ı (haritadan kesildi)
assets/astronaut_walk.png # 8 kareli sprite sheet: 0-3 yürüme, 4-7 bekleme/nefes (oyuncular kask rengiyle ayrılır)
assets/fix_*.png      # kapsül onarım katmanları
tools/build_assets.py # onarım katmanlarını üretir
tools/extract_npcs.py # görseldeki astronotları keser, yerlerini zeminle doldurur
tools/remove_mert.py  # konsol önündeki astronotu siler
tools/build_walk.py   # tek sprite'tan yürüme + nefes alma animasyonu üretir
tests/engine.test.js  # simülasyon testleri
tests/long.test.js    # uzun görev testleri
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

- [ ] Alternatif plan karşılaştırması: aynı arıza için iki planın süre/enerji/parça tablosu
- [x] Ses: alarm, onarım tamamlandı, kalkış geri sayımı (sessiz mod düğmesiyle)
- [ ] Mobil için ekran üstü yön tuşları
- [ ] Zorluk seviyeleri (`MODES`, başlangıç O₂/enerji)
- [ ] Kalkış anında haritada kapsülün yükselme animasyonu

## 5 dakikalık sunum akışı

1. **(0:00–0:40) Problem:** 22:00 UTC, üç arıza, 360 dakika, kilitli kalkış izni.
2. **(0:40–1:10) Ekibi çağır:** projektörde **Oda kur** → kod ve QR. Takım arkadaşları (isterse jüri) katılır, astronotlar ortada belirir.
3. **(1:10–3:45) Canlı demo:** NOVA önerisi → Deniz devre kartını döşer ve 12 kW kararını verir (iletişim mi Noel ışıkları mı?) → Elif aynı anda O₂ tüplerini çözüp doldurur → yanlış parça uyarısı → paralel onarımlar → jiroskop dengesi → kapsül adım adım düzelir → aile mesajları gelir → kalkış.
4. **(3:45–4:30) Teknik:** saf simülasyon motoru ve testler, sunucusuz çok oyunculu (ev sahibi doğrular, herkese yayınlar), erişilebilirlik.
5. **(4:30–5:00) Final:** "Mürettebat Noel sabahı evde!" ekranı.
