<?php
/**
 * Sentry-Push für Rising Spin: Sentry (WebHooks-Plugin, Projekte rising-spin-app/-server)
 * schickt neue oder wiederkehrende Probleme hierher, wir leiten eine kurze Meldung an ntfy weiter.
 *   https://rising-spin.com/hooks/sentry.php?k=<TOKEN>
 * Token und ntfy-Topic aus ~/rs-kauf/config.php. Es werden keine Nutzerdaten weitergegeben
 * (nur Fehlertitel, Version, Plattform, Link zu Sentry).
 */

declare(strict_types=1);

function rs_out(int $code, string $msg = 'ok'): void
{
    http_response_code($code);
    header('Content-Type: text/plain; charset=utf-8');
    echo $msg;
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    rs_out(405, 'POST');
}
$cfgPath = getenv('RS_KAUF_CONFIG') ?: dirname(__DIR__, 3) . '/rs-kauf/config.php';
$cfg = is_file($cfgPath) ? require $cfgPath : null;
if (!is_array($cfg) || empty($cfg['token'])) {
    rs_out(500, 'config');
}
if (!hash_equals((string) $cfg['token'], (string) ($_GET['k'] ?? ''))) {
    rs_out(403, 'nein');
}
$raw = (string) file_get_contents('php://input');
$p = json_decode($raw, true);
if (!is_array($p) || strlen($raw) > 2000000) {
    rs_out(400, 'payload');
}

// Format der Sentry-Integration (Alarm-Aktion): {action, data: {event: {...}, triggered_rule}}
if (isset($p['data']['event']) && is_array($p['data']['event'])) {
    $ev = $p['data']['event'];
    $ids = ['4512619560894544' => 'rising-spin-app', '4512516527685712' => 'rising-spin-server'];
    $p = ['project_slug' => $ids[(string) ($ev['project'] ?? '')] ?? '', 'level' => $ev['level'] ?? null,
        'culprit' => $ev['culprit'] ?? null, 'url' => $ev['web_url'] ?? null, 'event' => $ev];
}
$project = (string) ($p['project_slug'] ?? $p['project'] ?? '');
if (strpos($project, 'rising-spin') !== 0) {
    rs_out(200, 'fremdes projekt');
}
$ev = is_array($p['event'] ?? null) ? $p['event'] : [];
$tags = [];
foreach ($ev['tags'] ?? [] as $t) {
    if (is_array($t) && count($t) === 2) {
        $tags[(string) $t[0]] = (string) $t[1];
    }
}
$level = strtolower((string) ($p['level'] ?? $ev['level'] ?? 'error'));
$crash = $level === 'fatal' || ($tags['handled'] ?? '') === 'no';
$title = trim((string) ($ev['title'] ?? $p['message'] ?? 'Unbekannter Fehler'));
$title = mb_strlen($title) > 160 ? mb_substr($title, 0, 159) . '…' : $title;
$culprit = trim((string) ($p['culprit'] ?? $ev['culprit'] ?? ''));
$release = (string) ($tags['release'] ?? $ev['release'] ?? '');
$release = preg_replace('/^[^@]*@/', '', $release);   // "de.davidgroeger.risingspin@1.0.3" → "1.0.3"
$os = (string) ($tags['os.name'] ?? $tags['os'] ?? $ev['platform'] ?? '');
$where = $project === 'rising-spin-server' ? 'Server' : 'App';

$info = array_filter([$culprit, $release !== '' ? "v$release" : '', $os]);
$body = $title . ($info ? "\n" . implode(' · ', $info) : '');

$push = [
    'topic' => $cfg['ntfy_topic'],
    'title' => ($crash ? '💥 Absturz' : '⚠️ Fehler') . " Rising Spin ($where)",
    'message' => $body,
    'tags' => [$crash ? 'boom' : 'warning'],
    'priority' => $crash ? 4 : 3,
];
if (!empty($p['url']) && preg_match('~^https://[a-z0-9.-]*sentry\.io/~', (string) $p['url'])) {
    $push['click'] = (string) $p['url'];
}
if (!empty($cfg['dry_run'])) {
    error_log('PUSH ' . json_encode($push, JSON_UNESCAPED_UNICODE));
    rs_out(200);
}
$ctx = stream_context_create(['http' => [
    'method' => 'POST', 'header' => "Content-Type: application/json\r\n",
    'content' => json_encode($push, JSON_UNESCAPED_UNICODE), 'timeout' => 8, 'ignore_errors' => true,
]]);
@file_get_contents(rtrim($cfg['ntfy_server'] ?? 'https://ntfy.sh', '/') . '/', false, $ctx);
rs_out(200);
