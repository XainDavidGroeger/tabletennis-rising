<?php
/**
 * Bewertungs-Push für Rising Spin (nur per cPanel-Cronjob, nicht über das Web).
 *
 *   php ~/public_html/rising-spin.com/hooks/bewertungen.php
 *
 * Fragt neue Bewertungen mit Text bei Google Play (Android Publisher API) und Apple
 * (App Store Connect API) ab und schickt je eine Push-Nachricht über ntfy.
 * Zugangsdaten stehen in ~/rs-kauf/config.php:
 *   'google_sa'    => Pfad zur JSON-Schlüsseldatei des Dienstkontos
 *   'apple_key'    => Pfad zur .p8-Datei, 'apple_key_id' => '…', 'apple_issuer' => '…'
 * Gemerkt werden nur Hashes der schon gemeldeten Bewertungs-IDs (~/rs-kauf/bewertungen.txt).
 * Namen der Bewertenden werden nicht weitergegeben.
 */

declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

const RB_PACKAGE = 'de.davidgroeger.risingspin';
const RB_APPLE_APP = '6830364220';

$cfgPath = getenv('RS_KAUF_CONFIG') ?: dirname(__DIR__, 3) . '/rs-kauf/config.php';
$cfg = require $cfgPath;
$stateFile = $cfg['reviews_state'] ?? dirname($cfgPath) . '/bewertungen.txt';
$firstRun = !is_file($stateFile);
$seen = $firstRun ? [] : array_flip(file($stateFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES));
$dry = in_array('--dry', $argv, true);

function rb_b64u(string $s): string
{
    return rtrim(strtr(base64_encode($s), '+/', '-_'), '=');
}

function rb_http(string $method, string $url, array $headers = [], ?string $body = null): array
{
    $ctx = stream_context_create(['http' => [
        'method' => $method, 'header' => implode("\r\n", $headers) . "\r\n",
        'content' => $body ?? '', 'timeout' => 20, 'ignore_errors' => true,
    ]]);
    $res = @file_get_contents($url, false, $ctx);
    $code = (int) (explode(' ', $http_response_header[0] ?? 'x 0')[1] ?? 0);
    return [$code, $res === false ? null : json_decode($res, true)];
}

function rb_push(array $cfg, string $title, string $msg, int $prio, bool $dry): void
{
    if ($dry) {
        echo "PUSH p$prio | $title | $msg\n";
        return;
    }
    rb_http('POST', rtrim($cfg['ntfy_server'] ?? 'https://ntfy.sh', '/') . '/', ['Content-Type: application/json'],
        json_encode(['topic' => $cfg['ntfy_topic'], 'title' => $title, 'message' => $msg,
            'tags' => ['star'], 'priority' => $prio], JSON_UNESCAPED_UNICODE));
}

function rb_stars(int $n): string
{
    $n = max(1, min(5, $n));
    return str_repeat('⭐', $n);
}

function rb_cut(string $s, int $max = 300): string
{
    $s = trim(preg_replace('/\s+/u', ' ', $s));
    return mb_strlen($s) > $max ? mb_substr($s, 0, $max - 1) . '…' : $s;
}

/** @return array<int, array{id:string, stars:int, text:string, where:string}> */
function rb_google(array $cfg): array
{
    $sa = json_decode((string) @file_get_contents($cfg['google_sa']), true);
    if (!$sa) {
        throw new RuntimeException('Google-Schlüssel fehlt');
    }
    $now = time();
    $jwt = rb_b64u(json_encode(['alg' => 'RS256', 'typ' => 'JWT'])) . '.' . rb_b64u(json_encode([
        'iss' => $sa['client_email'], 'scope' => 'https://www.googleapis.com/auth/androidpublisher',
        'aud' => 'https://oauth2.googleapis.com/token', 'iat' => $now, 'exp' => $now + 3000,
    ]));
    openssl_sign($jwt, $sig, $sa['private_key'], OPENSSL_ALGO_SHA256);
    [$c, $tok] = rb_http('POST', 'https://oauth2.googleapis.com/token', ['Content-Type: application/x-www-form-urlencoded'],
        http_build_query(['grant_type' => 'urn:ietf:params:oauth:grant-type:jwt-bearer', 'assertion' => $jwt . '.' . rb_b64u($sig)]));
    if (empty($tok['access_token'])) {
        throw new RuntimeException("Google-Token $c");
    }
    [$c, $r] = rb_http('GET', 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/'
        . RB_PACKAGE . '/reviews?maxResults=100', ['Authorization: Bearer ' . $tok['access_token']]);
    if ($c !== 200) {
        throw new RuntimeException("Google-Reviews $c " . json_encode($r['error']['message'] ?? ''));
    }
    $out = [];
    foreach ($r['reviews'] ?? [] as $rv) {
        $u = $rv['comments'][0]['userComment'] ?? null;
        if (!$u) {
            continue;
        }
        $lang = strtoupper(substr((string) ($u['reviewerLanguage'] ?? ''), 0, 2));
        $ver = $u['appVersionName'] ?? '';
        // ID + Änderungszeit: auch geänderte Bewertungen melden
        $out[] = ['id' => 'g:' . $rv['reviewId'] . ':' . ($u['lastModified']['seconds'] ?? ''),
            'stars' => (int) ($u['starRating'] ?? 0), 'text' => (string) ($u['text'] ?? ''),
            'where' => trim('Google Play ' . ($lang !== '' ? "($lang)" : '') . ($ver !== '' ? " v$ver" : ''))];
    }
    return $out;
}

/** @return array<int, array{id:string, stars:int, text:string, where:string}> */
function rb_apple(array $cfg): array
{
    $key = (string) @file_get_contents($cfg['apple_key']);
    if ($key === '') {
        throw new RuntimeException('Apple-Schlüssel fehlt');
    }
    $now = time();
    $jwt = rb_b64u(json_encode(['alg' => 'ES256', 'kid' => $cfg['apple_key_id'], 'typ' => 'JWT'])) . '.'
        . rb_b64u(json_encode(['iss' => $cfg['apple_issuer'], 'iat' => $now, 'exp' => $now + 600, 'aud' => 'appstoreconnect-v1']));
    openssl_sign($jwt, $der, $key, OPENSSL_ALGO_SHA256);
    // DER → r||s (je 32 Byte)
    $o = 3 + (ord($der[1]) & 0x80 ? 1 : 0);
    $rl = ord($der[$o]);
    $r = substr($der, $o + 1, $rl);
    $sl = ord($der[$o + 2 + $rl]);
    $s = substr($der, $o + 3 + $rl, $sl);
    $raw = str_pad(ltrim($r, "\0"), 32, "\0", STR_PAD_LEFT) . str_pad(ltrim($s, "\0"), 32, "\0", STR_PAD_LEFT);
    [$c, $res] = rb_http('GET', 'https://api.appstoreconnect.apple.com/v1/apps/' . RB_APPLE_APP
        . '/customerReviews?sort=-createdDate&limit=50', ['Authorization: Bearer ' . $jwt . '.' . rb_b64u($raw)]);
    if ($c !== 200) {
        throw new RuntimeException("Apple-Reviews $c " . json_encode($res['errors'][0]['detail'] ?? ''));
    }
    $out = [];
    foreach ($res['data'] ?? [] as $rv) {
        $a = $rv['attributes'] ?? [];
        $text = trim(($a['title'] ?? '') . ': ' . ($a['body'] ?? ''), ': ');
        $out[] = ['id' => 'a:' . $rv['id'], 'stars' => (int) ($a['rating'] ?? 0), 'text' => $text,
            'where' => 'App Store (' . ($a['territory'] ?? '?') . ')'];
    }
    return $out;
}

$all = [];
$errors = [];
foreach (['google' => 'rb_google', 'apple' => 'rb_apple'] as $name => $fn) {
    $need = $name === 'google' ? 'google_sa' : 'apple_key';
    if (empty($cfg[$need])) {
        continue;
    }
    try {
        $all = array_merge($all, $fn($cfg));
    } catch (Throwable $e) {
        $errors[] = $e->getMessage();
    }
}

$new = 0;
foreach ($all as $rv) {
    $h = hash('sha256', $rv['id']);
    if (isset($seen[$h])) {
        continue;
    }
    $seen[$h] = 1;
    if ($firstRun) {
        continue;   // beim ersten Lauf alte Bewertungen nur merken
    }
    $new++;
    rb_push($cfg, rb_stars($rv['stars']) . ' Bewertung ' . $rv['where'], rb_cut($rv['text']), $rv['stars'] <= 2 ? 4 : 3, $dry);
}
if ($firstRun) {
    rb_push($cfg, 'Bewertungs-Push aktiv', count($all) . ' bisherige Bewertungen mit Text gemerkt, ab jetzt kommt jede neue.', 3, $dry);
}

// Fehler höchstens einmal am Tag melden
$errFile = $stateFile . '.fehler';
if ($errors && (!is_file($errFile) || filemtime($errFile) < time() - 86400)) {
    rb_push($cfg, '⚠️ Bewertungs-Push hakt', implode(' | ', $errors), 3, $dry);
    @touch($errFile);
}
if (!$dry) {
    file_put_contents($stateFile, implode("\n", array_slice(array_keys($seen), -2000)) . "\n", LOCK_EX);
}
echo date('c') . " neu=$new gesamt=" . count($all) . ($errors ? ' fehler=' . implode(' | ', $errors) : '') . "\n";
