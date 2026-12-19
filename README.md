<div align="center">

<img src="logo.svg" width="96" alt="LocalCrypt logo" />

# LocalCrypt

**Encrypt and decrypt text and files with a password. One HTML file, nothing leaves your machine.**

<p>
  <a href="https://github.com/mustafaunall/LocalCrypt/actions/workflows/ci.yml"><img src="https://github.com/mustafaunall/LocalCrypt/actions/workflows/ci.yml/badge.svg" alt="CI status" /></a>
  <a href="https://github.com/mustafaunall/LocalCrypt/releases/latest"><img src="https://img.shields.io/github/v/release/mustafaunall/LocalCrypt?style=flat-square&color=F5B83D&label=release" alt="Latest release" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/mustafaunall/LocalCrypt?style=flat-square&color=2EA043" alt="MIT license" /></a>
</p>
<p>
  <a href="#-how-it-works"><img src="https://img.shields.io/badge/cipher-AES--256--GCM-F5B83D?style=flat-square" alt="AES-256-GCM" /></a>
  <a href="#-how-it-works"><img src="https://img.shields.io/badge/KDF-PBKDF2--SHA256%20%C3%97%20600k-15181D?style=flat-square" alt="PBKDF2-SHA256, 600k rounds" /></a>
  <a href="index.html"><img src="https://img.shields.io/badge/dependencies-0-2EA043?style=flat-square" alt="Zero dependencies" /></a>
  <a href="#-privacy"><img src="https://img.shields.io/badge/network%20calls-0-2EA043?style=flat-square" alt="No network calls" /></a>
  <a href="#-features"><img src="https://img.shields.io/badge/PWA-installable-5A0FC8?style=flat-square" alt="Installable PWA" /></a>
  <a href="#-features"><img src="https://img.shields.io/badge/contrast-WCAG%20AA-0969DA?style=flat-square" alt="WCAG AA contrast" /></a>
</p>

<p>
  <a href="https://mustafaunall.github.io/LocalCrypt/"><b>🚀 Open the app</b></a>
  &nbsp;·&nbsp; <a href="https://github.com/mustafaunall/LocalCrypt/releases/latest/download/index.html"><b>⬇️ Download index.html</b></a>
  &nbsp;·&nbsp; <a href="#-usage">Usage</a>
  &nbsp;·&nbsp; <a href="#-how-it-works">How it works</a>
  &nbsp;·&nbsp; <a href="#%EF%B8%8F-security-status">Security</a>
  &nbsp;·&nbsp; <a href="#-t%C3%BCrk%C3%A7e">Türkçe</a>
</p>

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/screenshot-light.png" />
  <img src="docs/screenshot-dark.png" width="520" alt="LocalCrypt: choose Encrypt or Decrypt, type text or pick files, enter a password" />
</picture>

</div>

No server, no account, no install. Open `index.html` in any modern browser, type a password, get ciphertext back. Built for the moment you need to stash a note, a key, or a document somewhere you don't fully trust.

| 🔒 Private by design | 📦 One file | 🧪 Tested |
|---|---|---|
| Runs in your browser tab. A strict Content-Security-Policy stops the page from calling out, even by mistake. | `index.html` has no build step and no dependencies. Read it, audit it, keep a copy on a USB stick. | Automated tests run on every push: tamper, truncation, reordering, frozen vectors, offline guards. |

---

## ✨ Features

- 🔐 **Text and file encryption** — paste text and get a Base64 string back, or drop a file and download `name.ext.enc`. Files are sealed in 1 MiB chunks with a progress bar and a Cancel button, and the file name can be hidden inside the encrypted data
- 🗂️ **Several files at once** — select or drop more than one and they are packed into a single ZIP and encrypted together. Decrypting gives you back a normal `.zip`
- 💪 **Strength meter and passphrase generator** — live feedback while you type, or one click for a random 6-word passphrase (about 100 bits)
- 🪄 **Knows what you gave it** — paste LocalCrypt text, or pick a `.enc` or LocalCrypt file, and Decrypt is selected for you (with a message saying how to switch back)
- ⏲️ **Idle clear** — the password fields empty after 5 minutes without activity, and decrypted text disappears from the page after 5 minutes
- 🧷 **Typo protection** — encrypting asks for the password twice, because a mistyped password means data you can never open
- 🕰️ **Backward compatible** — data from the original LocalCrypt (100,000 rounds) still decrypts
- 🛡️ **Tamper detection** — the file header is authenticated, so edited data fails instead of decrypting to garbage
- ♿ **Built with accessibility in mind** — keyboard operable controls, visible focus, labelled fields, reduced-motion respected, and colour contrast that meets WCAG AA in both themes (checked by a test). It has not been tested with a screen reader yet
- 📲 **Installable and offline** — when served over https (or localhost), the browser can install LocalCrypt as an app, and it opens without a connection after the first visit
- 🚫 **No telemetry, no network calls from the page** — a Content-Security-Policy blocks every outgoing request. The only network use is the browser fetching the app's own files

## 🚀 Usage

1. Open `index.html` in Chrome, Safari, Firefox, or Edge. Double-click is enough. The hosted copy at [mustafaunall.github.io/LocalCrypt](https://mustafaunall.github.io/LocalCrypt/) runs the same file and can be installed from the browser's address bar or share menu. If you would rather not trust a host, download `index.html` and open it from disk.
2. Pick **Encrypt** or **Decrypt**, then **Text** or **File**.
3. Enter the password (twice when encrypting) and press the button.

For text, the result appears below with **Copy** and **Save as file**. For files, the download starts right away. After a successful run the password and source text are cleared.

Prefer a fixed version? Each [release](https://github.com/mustafaunall/LocalCrypt/releases) attaches `index.html` and a `SHA256SUMS` file, so you can check your copy with `shasum -a 256 -c SHA256SUMS`.

> ⚠️ **There is no password recovery.** Lose the password and the data is gone for good.

## 🔬 How it works

| Part | Choice |
|------|--------|
| Cipher | AES-256-GCM (authenticated encryption) |
| Key derivation | PBKDF2 with SHA-256, 600,000 rounds |
| Salt / nonce | 16 / 12 random bytes, new for every item |
| Header | Authenticated as additional data, so changing it breaks decryption |
| Files | Chunked format (v4): 1 MiB chunks, each sealed on its own. Chunk order, truncation and appended data are all detected |
| Several files | Packed into one standard ZIP (stored, with CRC-32), then encrypted like a single file, so the encrypted format is unchanged. Names are plain, cleaned and made unique |
| File name | Stored in a fixed 512-byte encrypted block, so the name and its length are not visible. The saved file gets a neutral name such as `localcrypt-1a2b3c4d.enc` |
| Passphrase generator | 6 pronounceable CVCVC words, picked with unbiased `crypto.getRandomValues` (~99.8 bits, no word list) |
| Crypto source | The browser's built-in [Web Crypto API](https://developer.mozilla.org/docs/Web/API/Web_Crypto_API). No third-party code |

Data layout, text (v2):

```
"LC2" 0x01 | iterations (u32, big-endian) | salt (16) | nonce (12) | ciphertext + GCM tag
```

Text output is this whole blob in Base64, so it always starts with `TEMy`. Data without the `LC2` header is treated as the legacy format (`salt | nonce | ciphertext`, 100,000 rounds).

Data layout, files (v4):

```
"LC4" 0x01 | iterations (u32) | chunk size (u32) | salt (16) | nonce prefix (7) | chunk 0 | chunk 1 | ...
chunk 0   = metadata: file name length (u16) + name, zero padded to 512 bytes
chunk 1.. = the file data
chunk nonce = prefix | chunk index (u32) | last-chunk flag (1 byte)
```

The header is authenticated with every chunk. The index stops chunks being swapped or repeated, and the last-chunk flag stops a file being cut short at a chunk boundary. Decryption returns nothing until every chunk has passed authentication, so a damaged file never yields partial output. Files made by earlier versions (v3, v2 and legacy v1) still open. v3 is the same layout without the metadata chunk.

## 🛡️ Security status

LocalCrypt does not implement any cipher itself. It uses standard primitives (AES-256-GCM and PBKDF2-SHA-256) through the browser's Web Crypto API. The file layouts around them, meaning the header, chunking, metadata block and ZIP packing, are this project's own design.

**It has not had an independent security review.** The tests cover round trips, wrong passwords, tampering, truncation, reordering and compatibility with frozen vectors, which shows the design behaves as described but not that it is free of flaws. Don't rely on it alone to protect high-stakes secrets.

Two limits no encryption tool can remove: malware or a malicious browser extension on your machine can read what you type, and the strength of your password sets how hard the data is to guess. If you use a hosted copy, you are trusting whoever hosts it to serve the code unchanged. For the highest trust, read `index.html` (it is one file, with no dependencies) and open your own copy from disk.

To report a problem, see [SECURITY.md](SECURITY.md).

## 🙈 What stays visible

Encryption hides the content and, for files, the name. It does not hide everything:

- That the file is LocalCrypt output (`LC4` at the start) and its approximate size, which is the original size plus a small fixed overhead.
- The file name you choose when you turn **Hide the file name** off, because then the saved file keeps it.
- Anything outside the file, such as when it was saved or where it is stored.

## 🔒 Privacy

- Everything runs in your browser tab. Passwords and plaintext are never sent anywhere.
- The page ships with a strict Content-Security-Policy (`default-src 'none'`), so it cannot load remote code or call out, even by mistake.
- The service worker (used only for offline and install) caches the app's own files. It handles plain same-origin GET requests and nothing else, so passwords, text and files never pass through it.
- Passwords are cleared from the page after 5 idle minutes, and so is decrypted text. This is a convenience for a screen left open, not a defence against someone who already has access to your browser.
- Theme choice is the only thing stored (`localStorage`). Passwords and content are never saved.

## ⚠️ Limits

- Files are read and processed one chunk at a time, but the result is assembled as a download in the browser, so very large files still need memory about the size of the output. Files over 2 GB are refused. Files from older versions (v2 and v1) are loaded whole to decrypt.
- Several files are packed into one ZIP first, stored without compression, up to 1,000 files and 2 GB in total. Folders are not supported: choose the files inside, or zip the folder yourself. Decrypt works on one file at a time.
- Automatic Decrypt detection can't recognise files from the very first LocalCrypt version (no header) unless they end in `.enc`. Choose Decrypt by hand for those.
- The strength meter is an estimate, not a guarantee. Passwords you type are scored down because people pick predictable ones.
- A strong password matters. 600,000 rounds slow down guessing, but they can't rescue a weak one. Prefer a long passphrase.
- Metadata isn't hidden: the file name you choose and the approximate size of the data stay visible.

## 🧪 Development

There is no build step. Edit `index.html` and reload.

```bash
# serve locally if you want http:// instead of file://
python3 -m http.server 8000

# the service worker and install files (sw.js, manifest.webmanifest, icons/) only matter over http(s);
# when you change index.html, bump CACHE in sw.js so installed copies refresh

# run the tests (Node 22 or newer, no dependencies)
node --test
```

## 📄 License

[MIT](LICENSE)

---

<details>
<summary>🇹🇷 Türkçe</summary>

## LocalCrypt Nedir?

LocalCrypt, metin ve dosyaları bir parola ile şifreleyip çözen **tek dosyalık bir HTML aracıdır**. Sunucu, hesap ya da kurulum gerekmez. `index.html` dosyasını tarayıcıda aç, parolayı yaz, şifreli çıktıyı al. Hiçbir veri bilgisayarından çıkmaz.

### Özellikler

- Metin ve dosya şifreleme: metni Base64 olarak al, dosyayı `ad.uzanti.enc` olarak indir. Dosyalar 1 MiB'lık parçalar halinde şifrelenir, ilerleme çubuğu ve İptal düğmesi vardır, dosya adı şifreli verinin içine gizlenebilir
- Birden fazla dosya: birkaç dosya seçip ya da bırakırsan tek bir ZIP'e paketlenip birlikte şifrelenir. Çözünce normal bir `.zip` elde edersin
- Parola gücü göstergesi ve parola üretici: yazarken canlı geri bildirim, ya da tek tıkla rastgele 6 kelimelik parola cümlesi (yaklaşık 100 bit)
- Ne verdiğini anlar: LocalCrypt metni yapıştırırsan ya da `.enc` veya LocalCrypt dosyası seçersen Decrypt kendiliğinden seçilir (nasıl geri döneceğini söyleyen bir mesajla)
- Boşta temizleme: 5 dakika işlem yapılmazsa parola alanları boşalır, çözülmüş metin de 5 dakika sonra sayfadan kalkar
- Yazım hatası koruması: şifrelerken parolayı iki kez ister, çünkü yanlış yazılmış parola açılamayan veri demektir
- Geriye dönük uyumlu: eski LocalCrypt ile (100.000 tur) şifrelenmiş veriler hâlâ çözülür
- Kurcalama tespiti: başlık doğrulandığı için değiştirilmiş veri çözülmez, anlamsız çıktı da vermez
- Erişilebilirlik gözetilerek yapıldı: klavyeyle kullanılabilir, görünür odak, etiketli alanlar, iki temada WCAG AA kontrast (testle korunuyor). Ekran okuyucuyla henüz test edilmedi
- Kurulabilir ve çevrimdışı: https (ya da localhost) üzerinden sunulursa tarayıcı LocalCrypt'i uygulama olarak kurabilir, ilk ziyaretten sonra bağlantısız açılır
- Telemetri yok, sayfa ağ isteği yapmaz: Content-Security-Policy tüm giden istekleri engeller. Tek ağ kullanımı, tarayıcının uygulamanın kendi dosyalarını çekmesidir

### Kullanım

1. `index.html` dosyasını Chrome, Safari, Firefox veya Edge'de aç. Çift tıklamak yeterli.
2. **Şifrele** (Encrypt) veya **Çöz** (Decrypt), sonra **Metin** (Text) veya **Dosya** (File) seç.
3. Parolayı gir (şifrelerken iki kez) ve butona bas.

Metinde sonuç aşağıda görünür, **Copy** ve **Save as file** düğmeleri vardır. Dosyada indirme hemen başlar. İşlem başarılı olunca parola ve kaynak metin temizlenir.

> ⚠️ **Parola kurtarma yoktur.** Parolayı kaybedersen veri kalıcı olarak kaybolur.

### Nasıl Çalışır?

- Şifreleme: AES-256-GCM
- Anahtar türetme: PBKDF2, SHA-256, 600.000 tur
- Her kayıt için rastgele 16 baytlık salt ve 12 baytlık nonce
- Başlık, ek veri olarak doğrulanır; değiştirilirse çözme başarısız olur
- Yalnızca tarayıcının yerleşik Web Crypto API'si kullanılır, üçüncü parti kod yoktur

Veri düzeni, metin (v2):

```
"LC2" 0x01 | tur sayısı (u32) | salt (16) | nonce (12) | şifreli veri + GCM etiketi
```

Veri düzeni, dosya (v4):

```
"LC4" 0x01 | tur sayısı (u32) | parça boyutu (u32) | salt (16) | nonce öneki (7) | parça 0 | parça 1 | ...
parça 0   = üst veri: dosya adı uzunluğu (u16) + ad, 512 bayta sıfırla doldurulur
parça 1.. = dosya verisi
parça nonce'u = önek | parça sırası (u32) | son-parça bayrağı (1 bayt)
```

Başlık her parça ile birlikte doğrulanır. Sıra numarası parçaların yer değiştirmesini veya tekrarlanmasını, son-parça bayrağı da dosyanın parça sınırında kesilmesini engeller. Tüm parçalar doğrulanmadan hiçbir çıktı verilmez, bozuk dosya kısmi veri vermez. Eski sürümlerin (v3, v2 ve v1) dosyaları hâlâ açılır. v3, üst veri parçası olmayan aynı düzendir.

### Güvenlik Durumu

LocalCrypt kendi şifreleme algoritmasını yazmaz. Standart yapı taşlarını (AES-256-GCM ve PBKDF2-SHA-256) tarayıcının Web Crypto API'si üzerinden kullanır. Bunların etrafındaki dosya düzenleri, yani başlık, parçalama, üst veri bloğu ve ZIP paketleme, bu projenin kendi tasarımıdır.

**Bağımsız bir güvenlik incelemesinden geçmemiştir.** Testler gidiş-dönüş, yanlış parola, kurcalama, kesme, yer değiştirme ve dondurulmuş vektörlerle uyumu kapsar. Bu, tasarımın anlatıldığı gibi davrandığını gösterir ama kusursuz olduğunu göstermez. Yüksek riskli sırları korumak için tek başına ona güvenme.

Hiçbir şifreleme aracının ortadan kaldıramayacağı iki sınır var: bilgisayarındaki zararlı yazılım ya da kötü bir tarayıcı eklentisi yazdıklarını okuyabilir, ve verinin tahmin edilmesinin ne kadar zor olduğunu parolanın gücü belirler. Barındırılan bir kopya kullanırsan, kodu değiştirmeden sunduğuna güvenmiş olursun. En yüksek güven için `index.html` dosyasını oku (tek dosya, bağımlılık yok) ve kendi kopyanı diskten aç.

Bir sorun bildirmek için [SECURITY.md](SECURITY.md) dosyasına bak.

### Nelerin Görünür Kaldığı

Şifreleme içeriği ve dosyalarda adı gizler, ama her şeyi değil:

- Dosyanın LocalCrypt çıktısı olduğu (başta `LC4`) ve yaklaşık boyutu görünür.
- **Hide the file name** seçeneğini kapatırsan seçtiğin ad görünür, çünkü kaydedilen dosya o adı taşır.
- Dosyanın dışındaki her şey: ne zaman kaydedildiği, nerede durduğu.

### Gizlilik

- Her şey tarayıcı sekmende çalışır. Parola ve düz metin hiçbir yere gönderilmez.
- Sıkı bir Content-Security-Policy (`default-src 'none'`) dışarıya istek atılmasını engeller.
- Parolalar ve çözülmüş metin 5 dakika sonra sayfadan silinir. Bu, açık bırakılmış bir ekran için bir kolaylıktır, tarayıcına zaten erişimi olan birine karşı bir koruma değildir.
- Yalnızca tema tercihi saklanır. Parola ve içerik asla kaydedilmez.

### Sınırlar

- Dosyalar parça parça okunup işlenir, ama sonuç tarayıcıda indirilecek bir dosya olarak birleştirilir. Bu yüzden çok büyük dosyalar yine çıktı boyutuna yakın bellek ister. 2 GB üstü dosyalar reddedilir. Eski sürümlerin (v2 ve v1) dosyaları çözülürken tamamen belleğe alınır.
- Birden fazla dosya önce sıkıştırmasız tek bir ZIP'e paketlenir, en fazla 1.000 dosya ve toplam 2 GB. Klasörler desteklenmez: içindeki dosyaları seç ya da klasörü kendin zipleyip ver. Decrypt aynı anda tek dosyayla çalışır.
- Otomatik Decrypt algılaması, ilk LocalCrypt sürümünün dosyalarını (başlıksız) `.enc` ile bitmiyorsa tanıyamaz. Onlar için Decrypt'i elle seç.
- Güç göstergesi bir tahmindir, garanti değildir. Kendi yazdığın parolalar tahmin edilebilir olduğu için puan düşürülür.
- Güçlü bir parola şart. 600.000 tur tahmin etmeyi yavaşlatır ama zayıf parolayı kurtarmaz. Uzun bir parola cümlesi tercih et.
- Üst veri gizlenmez: seçtiğin dosya adı ve verinin yaklaşık boyutu görünür kalır.

### Geliştirme

Derleme adımı yok. `index.html` dosyasını düzenle, sayfayı yenile. Testler için: `node --test` (Node 22 veya üstü, bağımlılık yok).

### Lisans

[MIT](LICENSE)

</details>
