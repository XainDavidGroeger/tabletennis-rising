<?php
/**
 * Kauf-Push für Rising Spin.
 *
 * Empfängt Kauf-Meldungen der Stores und schickt eine Push-Nachricht über ntfy aufs Handy.
 *   Google Play (Pub/Sub-Push):           https://rising-spin.com/hooks/kauf.php?k=<TOKEN>&q=google
 *   Apple (Server Notifications V2):      https://rising-spin.com/hooks/kauf.php?k=<TOKEN>&q=apple
 *
 * Geheimnisse (Token, ntfy-Topic) stehen NICHT im Repo, sondern in ~/rs-kauf/config.php
 * (außerhalb des Web-Ordners, den der Git-Deploy per rsync --delete überschreibt):
 *   <?php return ['token' => '...', 'ntfy_topic' => '...'];
 *
 * Es werden keine Kundendaten gespeichert oder weitergegeben: an ntfy gehen nur Plattform,
 * Produkt, Preis, Land und Uhrzeit. Lokal bleibt nur eine Liste der letzten Meldungs-IDs
 * (gegen doppelte Pushes bei Wiederholungen der Stores).
 */

declare(strict_types=1);

const RS_PACKAGE = 'de.davidgroeger.risingspin';
const RS_PRODUCTS = ['rising_spin_vollversion' => 'Vollversion'];
// Google schickt keinen Preis mit: Listenpreis als Hinweis.
const RS_GOOGLE_PRICE = '4,99 €';
// SHA-256 von „Apple Root CA - G3“ (https://www.apple.com/certificateauthority/AppleRootCA-G3.cer)
const RS_APPLE_ROOT_SHA256 = '63343abfb89a6a03ebb57e9b3f5fa7be7c4f5c756f3017b3a8c488c3653e9179';

function rs_config(): array
{
    $path = getenv('RS_KAUF_CONFIG') ?: dirname(__DIR__, 3) . '/rs-kauf/config.php';
    $cfg = is_file($path) ? require $path : null;
    if (!is_array($cfg) || empty($cfg['token']) || empty($cfg['ntfy_topic'])) {
        rs_end(500, 'config');
    }
    $cfg['state'] = $cfg['state'] ?? dirname($path) . '/gesehen.txt';
    if (!empty($cfg['test_apple_root'])) {   // nur für lokale Tests mit eigener Kette
        $GLOBALS['rs_root'] = $cfg['test_apple_root'];
    }
    return $cfg;
}

function rs_end(int $code, string $msg = 'ok'): void
{
    http_response_code($code);
    header('Content-Type: text/plain; charset=utf-8');
    echo $msg;
    exit;
}

function rs_b64url(string $s): string
{
    $s = strtr($s, '-_', '+/');
    return (string) base64_decode($s . str_repeat('=', (4 - strlen($s) % 4) % 4), true);
}

/** Schon gemeldet? Merkt sich die letzten 500 IDs (nur IDs, keine Inhalte). */
function rs_seen(array $cfg, string $id): bool
{
    $file = $cfg['state'];
    $ids = is_file($file) ? file($file, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) : [];
    $h = hash('sha256', $id);
    if (in_array($h, $ids, true)) {
        return true;
    }
    $ids[] = $h;
    @file_put_contents($file, implode("\n", array_slice($ids, -500)) . "\n", LOCK_EX);
    return false;
}

function rs_push(array $cfg, string $title, string $body, string $tags, int $prio = 4): bool
{
    if (!empty($cfg['dry_run'])) {   // nur für lokale Tests
        error_log("PUSH [$tags p$prio] $title | $body");
        return true;
    }
    // JSON-Variante von ntfy: Titel/Text mit Emojis ohne Header-Kodierung
    $ctx = stream_context_create(['http' => [
        'method' => 'POST',
        'header' => "Content-Type: application/json\r\n",
        'content' => json_encode([
            'topic' => $cfg['ntfy_topic'], 'title' => $title, 'message' => $body,
            'tags' => [$tags], 'priority' => $prio,
        ], JSON_UNESCAPED_UNICODE),
        'timeout' => 8,
        'ignore_errors' => true,
    ]]);
    $res = @file_get_contents(rtrim($cfg['ntfy_server'] ?? 'https://ntfy.sh', '/') . '/', false, $ctx);
    return $res !== false && strpos($http_response_header[0] ?? '', ' 200') !== false;
}

function rs_now(): string
{
    return (new DateTime('now', new DateTimeZone('Europe/Berlin')))->format('d.m. H:i');
}

function rs_product(string $id): string
{
    return RS_PRODUCTS[$id] ?? $id;
}

/* ------------------------------------------------------------------ Apple */

/** Prüft eine Apple-JWS (x5c-Kette bis Apple Root CA G3, ES256) und gibt den Payload zurück. */
function rs_apple_jws(string $jws, bool $checkSig = true): ?array
{
    $parts = explode('.', $jws);
    if (count($parts) !== 3) {
        return null;
    }
    $head = json_decode(rs_b64url($parts[0]), true);
    $data = json_decode(rs_b64url($parts[1]), true);
    if (!is_array($head) || !is_array($data)) {
        return null;
    }
    if (!$checkSig) {
        return $data;
    }
    if (($head['alg'] ?? '') !== 'ES256' || count($head['x5c'] ?? []) < 3) {
        return null;
    }
    $pem = [];
    foreach (array_slice($head['x5c'], 0, 3) as $der64) {
        $pem[] = "-----BEGIN CERTIFICATE-----\n" . chunk_split($der64, 64, "\n") . "-----END CERTIFICATE-----\n";
    }
    if (hash('sha256', (string) base64_decode($head['x5c'][2])) !== ($GLOBALS['rs_root'] ?? RS_APPLE_ROOT_SHA256)) {
        return null;
    }
    // Kette: Blatt ← Zwischen ← Root (je mit dem Schlüssel des Ausstellers geprüft)
    for ($i = 0; $i < 2; $i++) {
        $issuerKey = openssl_pkey_get_public($pem[$i + 1]);
        if ($issuerKey === false || openssl_x509_verify($pem[$i], $issuerKey) !== 1) {
            return null;
        }
    }
    foreach ([0, 1] as $i) {   // Gültigkeitszeitraum
        $c = openssl_x509_parse($pem[$i]);
        if (!$c || time() < $c['validFrom_time_t'] || time() > $c['validTo_time_t']) {
            return null;
        }
    }
    // Apple-Markierungen: Blatt = Store-Signatur (…6.11.1), Zwischen = WWDR (…6.2.1)
    $leafExt = openssl_x509_parse($pem[0])['extensions'] ?? [];
    $midExt = openssl_x509_parse($pem[1])['extensions'] ?? [];
    if (!isset($leafExt['1.2.840.113635.100.6.11.1'], $midExt['1.2.840.113635.100.6.2.1'])) {
        return null;
    }
    // ES256: JWS-Signatur ist r||s (64 Byte) → für OpenSSL in DER umwandeln
    $sig = rs_b64url($parts[2]);
    if (strlen($sig) !== 64) {
        return null;
    }
    $der = rs_ecdsa_der(substr($sig, 0, 32), substr($sig, 32));
    $ok = openssl_verify($parts[0] . '.' . $parts[1], $der, openssl_pkey_get_public($pem[0]), OPENSSL_ALGO_SHA256);
    return $ok === 1 ? $data : null;
}

function rs_ecdsa_der(string $r, string $s): string
{
    $int = function (string $x): string {
        $x = ltrim($x, "\0");
        if ($x === '' || ord($x[0]) > 0x7f) {
            $x = "\0" . $x;
        }
        return "\x02" . chr(strlen($x)) . $x;
    };
    $seq = $int($r) . $int($s);
    return "\x30" . chr(strlen($seq)) . $seq;
}

function rs_apple(array $cfg, string $raw): void
{
    $body = json_decode($raw, true);
    $check = empty($cfg['skip_apple_sig']);
    $n = is_array($body) && isset($body['signedPayload']) ? rs_apple_jws($body['signedPayload'], $check) : null;
    if (!$n) {
        rs_end(400, 'payload');
    }
    $type = $n['notificationType'] ?? '';
    $sub = $n['subtype'] ?? '';
    $d = $n['data'] ?? [];
    if (($d['bundleId'] ?? RS_PACKAGE) !== RS_PACKAGE) {
        rs_end(200, 'fremde app');
    }
    if (rs_seen($cfg, 'apple:' . ($n['notificationUUID'] ?? $raw))) {
        rs_end(200, 'doppelt');
    }
    $sandbox = ($d['environment'] ?? 'Production') !== 'Production' ? ' (Sandbox)' : '';

    if ($type === 'TEST') {
        rs_push($cfg, 'Test Apple' . $sandbox, 'Apple-Benachrichtigungen kommen an. ' . rs_now(), 'white_check_mark', 3);
        rs_end(200);
    }
    if (!in_array($type, ['ONE_TIME_CHARGE', 'REFUND', 'REFUND_REVERSED'], true)) {
        rs_end(200, 'ignoriert');   // Abo-Typen usw. betreffen Rising Spin nicht
    }
    $t = isset($d['signedTransactionInfo']) ? (rs_apple_jws($d['signedTransactionInfo'], $check) ?? []) : [];
    $prod = rs_product((string) ($t['productId'] ?? '?'));
    $price = isset($t['price'], $t['currency'])
        ? number_format($t['price'] / 1000, 2, ',', '.') . ' ' . ($t['currency'] === 'EUR' ? '€' : $t['currency'])
        : '';
    $land = (string) ($t['storefront'] ?? '');
    $info = trim($prod . ($price !== '' ? " $price" : '') . ($land !== '' ? " · $land" : '') . ' · ' . rs_now());

    if ($type === 'ONE_TIME_CHARGE') {
        $free = isset($t['price']) && (int) $t['price'] === 0;
        rs_push($cfg, ($free ? '🎟 Code eingelöst Apple' : '💰 Kauf Apple') . $sandbox, $info, $free ? 'ticket' : 'moneybag', $free ? 3 : 4);
    } elseif ($type === 'REFUND') {
        rs_push($cfg, '↩️ Erstattung Apple' . $sandbox, $info, 'leftwards_arrow_with_hook', 3);
    } else {
        rs_push($cfg, 'Erstattung zurückgenommen Apple' . $sandbox, $info, 'moneybag', 3);
    }
    rs_end(200);
}

/* ----------------------------------------------------------------- Google */

function rs_google(array $cfg, string $raw): void
{
    $body = json_decode($raw, true);
    $msg = is_array($body) ? ($body['message'] ?? null) : null;
    $n = is_array($msg) && isset($msg['data']) ? json_decode((string) base64_decode($msg['data'], true), true) : null;
    if (!is_array($n)) {
        rs_end(400, 'payload');
    }
    if (($n['packageName'] ?? '') !== RS_PACKAGE) {
        rs_end(200, 'fremde app');
    }
    if (rs_seen($cfg, 'google:' . ($msg['messageId'] ?? $msg['message_id'] ?? $raw))) {
        rs_end(200, 'doppelt');
    }
    $when = isset($n['eventTimeMillis'])
        ? (new DateTime('@' . intdiv((int) $n['eventTimeMillis'], 1000)))->setTimezone(new DateTimeZone('Europe/Berlin'))->format('d.m. H:i')
        : rs_now();

    if (isset($n['testNotification'])) {
        rs_push($cfg, 'Test Google Play', 'Play-Benachrichtigungen kommen an. ' . $when, 'white_check_mark', 3);
    } elseif (isset($n['oneTimeProductNotification'])) {
        $o = $n['oneTimeProductNotification'];
        $prod = rs_product((string) ($o['sku'] ?? '?'));
        if ((int) ($o['notificationType'] ?? 0) === 1) {          // ONE_TIME_PRODUCT_PURCHASED
            rs_push($cfg, '💰 Kauf Google Play', "$prod " . RS_GOOGLE_PRICE . " · $when", 'moneybag', 4);
        } elseif ((int) ($o['notificationType'] ?? 0) === 2) {    // ONE_TIME_PRODUCT_CANCELED
            rs_push($cfg, 'Kauf abgebrochen Google Play', "$prod · $when", 'x', 2);
        }
    } elseif (isset($n['voidedPurchaseNotification'])) {
        rs_push($cfg, '↩️ Erstattung Google Play', "Vollversion · $when", 'leftwards_arrow_with_hook', 3);
    }
    rs_end(200);   // alles andere (Abos) ignorieren, aber quittieren
}

/* ------------------------------------------------------------------- Start */

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    rs_end(405, 'POST');
}
$cfg = rs_config();
if (!hash_equals((string) $cfg['token'], (string) ($_GET['k'] ?? ''))) {
    rs_end(403, 'nein');
}
$raw = (string) file_get_contents('php://input');
if (strlen($raw) > 200000) {
    rs_end(413, 'zu gross');
}
$q = $_GET['q'] ?? '';
if ($q === 'apple') {
    rs_apple($cfg, $raw);
} elseif ($q === 'google') {
    rs_google($cfg, $raw);
}
rs_end(404, 'quelle');
