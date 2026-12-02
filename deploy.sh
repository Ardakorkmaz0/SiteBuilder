#!/usr/bin/env bash
# Tek komutla dağıtım.
#
# Bu uygulama üç ayrı katman: Django konteynerde çalışır, arayüz DERLENMİŞ
# statik dosyalardır, ve Caddy hangi isteğin hangisine gideceğine karar verir.
# Sunucuda "git pull" yalnızca birincisini günceller — arayüz derlenip
# yüklenmezse tarayıcı eski paketi almaya devam eder ve hiçbir şey değişmemiş
# gibi görünür. Bu betik üçünü de sırayla yapar ve sonunda CANLIDAN doğrular.
#
# Kullanım:  bash deploy.sh
set -euo pipefail
# Türkçe yerel ayarda (tr_TR) grep'in [A-Za-z] aralığı büyük "I"yı kaçırıyor;
# paket adında I geçince derlenen paket bulunamıyor ve betik sessizce duruyor.
export LC_ALL=C

HOST="${SITEBUILDER_HOST:-SiteBuilt}"   # ~/.ssh/config içindeki isim
REMOTE_APP="/home/ubuntu/sitebuilder"
REMOTE_WEB="/srv/sitebuilder/dist"
SITE="${SITEBUILDER_URL:-https://sitebuilt.app}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

say() { printf '\n\033[1;35m==> %s\033[0m\n' "$1"; }

# --- 0. Gönderilmemiş commit var mı ----------------------------------------
say "Depo durumu"
cd "$ROOT"
if [ -n "$(git status --porcelain)" ]; then
  echo "UYARI: commit'lenmemiş değişiklikler var; bunlar dağıtılmayacak (arayüz de HEAD'den derlenir):"
  git status --short
fi
AHEAD="$(git rev-list --count '@{u}..HEAD' 2>/dev/null || echo 0)"
if [ "$AHEAD" != "0" ]; then
  echo "HATA: $AHEAD commit push edilmemiş. Önce: git push"
  exit 1
fi
echo "yerel HEAD: $(git rev-parse --short HEAD)"

# --- 1. Arayüzü derle -------------------------------------------------------
# VITE_API_URL derleme anında gömülür; frontend/.env.production'dan gelir.
#
# Arayüz, çalışma klasöründen DEĞİL, commit'lenmiş HEAD'in temiz bir kopyasından
# derlenir. Backend sunucuda `git pull` ile commit'lenmiş koddan gelir; arayüz de
# öyle olmalı. Eskiden çalışma klasörü derleniyordu: yukarıdaki "dağıtılmayacak"
# uyarısına rağmen commit'lenmemiş yarım işler canlı arayüze giriyordu.
say "Arayüz derleniyor"
if [ ! -f "$ROOT/frontend/.env.production" ]; then
  echo "HATA: frontend/.env.production yok; API adresi olmadan derlenemez."
  exit 1
fi
BUILD_DIR="$(mktemp -d)"
trap 'rm -rf "$BUILD_DIR"' EXIT
git -C "$ROOT" archive HEAD frontend | tar -x -C "$BUILD_DIR"
cp "$ROOT/frontend/.env.production" "$BUILD_DIR/frontend/"
ln -s "$ROOT/frontend/node_modules" "$BUILD_DIR/frontend/node_modules"
cd "$BUILD_DIR/frontend"
npm run build
DIST="$BUILD_DIR/frontend/dist"
BUNDLE="$(grep -oE 'assets/index-[A-Za-z0-9_-]+\.js' "$DIST/index.html" | head -1)"
echo "derlenen paket: $BUNDLE (HEAD $(git -C "$ROOT" rev-parse --short HEAD))"

# --- 2. Backend: kodu çek, yeniden derle, migration'ları uygula -------------
say "Backend güncelleniyor"
ssh "$HOST" "cd $REMOTE_APP && git pull --ff-only && sudo docker compose up -d --build"

# --- 3. Arayüzü yükle -------------------------------------------------------
# Yeni paket eskisinin ÜSTÜNE konur; eski parçalar hemen silinmez. Dağıtımdan
# önce açılmış bir sekme, sonradan yüklenen parçaları (editör, sihirbaz, şablon
# galerisi…) kendi eski adlarıyla ister. Eskiden hepsi silindiği için o sekme
# "Bu ekranda bir sorun oluştu" ekranına düşüyordu: sunucu olmayan dosya yerine
# index.html döndürüyor. Hash'li adlar çakışmaz; birikmesin diye yalnızca
# KEEP_DAYS günden eski parçalar silinir. Hangi sürümün canlı olduğunu
# index.html söyler (aşağıdaki doğrulama ona bakar).
#
# Dosyalar yerine tek tek TAŞINIR ve index.html en son değişir
# (deploy/install-dist.sh). Tarayıcılar /assets/ içindekileri bir yıl saklıyor:
# yarısı yazılmışken okunan bir betik o tarayıcıda bozuk kalırdı.
KEEP_DAYS="${SITEBUILDER_KEEP_ASSET_DAYS:-14}"
say "Arayüz yükleniyor"
tar czf /tmp/sb-dist.tgz -C "$DIST" .
scp -q /tmp/sb-dist.tgz "$HOST:/tmp/"
ssh "$HOST" "sudo bash -s -- /tmp/sb-dist.tgz $REMOTE_WEB $KEEP_DAYS && rm /tmp/sb-dist.tgz" < "$ROOT/deploy/install-dist.sh"
rm -f /tmp/sb-dist.tgz

# --- 4. CANLIDAN doğrula ----------------------------------------------------
# "Yükledim" ile "çalışıyor" farklı şeyler. Servis edilen index.html gerçekten
# az önce derlediğimiz paketi mi çağırıyor, ona bakılır.
say "Canlı doğrulama"
LIVE="$(curl -s -H 'Cache-Control: no-cache' "$SITE/" | grep -oE 'assets/index-[A-Za-z0-9_-]+\.js' | head -1)"
if [ "$LIVE" != "$BUNDLE" ]; then
  echo "HATA: canlıdaki paket '$LIVE', derlenen '$BUNDLE'. Yükleme geçmemiş."
  exit 1
fi
echo "servis edilen paket doğru: $LIVE"

fail=0
check() { # yol  beklenen_kod  açıklama
  code="$(curl -s -o /dev/null -w '%{http_code}' "$SITE/$1")"
  if [ "$code" = "$2" ]; then
    printf '  %-22s %s  %s\n' "/$1" "$code" "$3"
  else
    printf '  %-22s %s  BEKLENEN %s — %s\n' "/$1" "$code" "$2" "$3"
    fail=1
  fi
}
# Bu satırlar Caddy'nin yönlendirmesini sınar. Django'nun sahip olduğu bir yol
# değiştiğinde /etc/caddy/Caddyfile de güncellenmeli; unutulursa burada patlar.
check "api/public/config/" 200 "API"
check "admin"              200 "uygulamanın kendi paneli (SPA)"
check "admin/settings"     200 "ayar sayfası (SPA)"
check "django-admin/"      302 "Django admin"
check "yok-boyle-bir-sayfa" 200 "404 ekranı (SPA)"

if [ "$fail" != "0" ]; then
  echo
  echo "Bazı yollar beklenen yere gitmiyor. Büyük ihtimalle /etc/caddy/Caddyfile"
  echo "içindeki '@backend path ...' satırı kodla uyumsuz. Bak ve düzelt:"
  echo "  ssh $HOST 'sudo nano /etc/caddy/Caddyfile && sudo systemctl reload caddy'"
  exit 1
fi

say "Bitti — $SITE güncel"
