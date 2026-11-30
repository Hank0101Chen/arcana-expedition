"""Explicit public files and HTTP origin policy for the self-hosted game."""
from urllib.parse import unquote, urlsplit

# Adding a file to dist must not silently publish a backup, key, or .env file.
# New game assets must be reviewed and deliberately added here.
PUBLIC_FILES = frozenset({
    'index.html', 'app.js', 'style.css', 'data.json', 'combat.js',
    'event-queue.js', 'game.js', 'hud-layout.js', 'party.js',
    'presentation-state.js', 'questions.js', 'rules.js', 'scene.js', 'vitals.js',
    'assets/model-sources-additions.json',
    'assets/models/Barbarian.glb', 'assets/models/Knight.glb',
    'assets/models/Mage.glb', 'assets/models/Rogue.glb',
    'assets/models/Rogue_Hooded.glb', 'assets/models/Skeleton_Mage.glb',
    'assets/models/Skeleton_Minion.glb', 'assets/models/Skeleton_Rogue.glb',
    'assets/models/Skeleton_Warrior.glb', 'assets/models/LICENSE.txt',
    'assets/models/Skeletons-LICENSE.txt', 'vendor/three/LICENSE',
    'vendor/three/three.core.js', 'vendor/three/three.module.js',
    'vendor/three/addons/loaders/GLTFLoader.js',
    'vendor/three/addons/utils/BufferGeometryUtils.js',
    'vendor/three/addons/utils/SkeletonUtils.js',
})

CONTENT_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.glb': 'model/gltf-binary',
    '.txt': 'text/plain; charset=utf-8',
    '': 'text/plain; charset=utf-8',
}

# The hash authorizes only index.html's fixed import map, not arbitrary inline JS.
# data:/blob: are used by the GLTF loader for embedded model resources.
CONTENT_SECURITY_POLICY = '; '.join([
    "default-src 'self'",
    "script-src 'self' 'sha256-gh7NRJ7MEWdYUGMcXx0SUMJY93gUi2UqlztG1amlvwA='",
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob:",
    "connect-src 'self' data: blob:",
    "object-src 'none'", "base-uri 'none'", "frame-ancestors 'none'",
    "form-action 'self'", "frame-src 'none'", "worker-src 'none'",
])

SECURITY_HEADERS = {
    'Content-Security-Policy': CONTENT_SECURITY_POLICY,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), usb=(), local-network-access=()',
}


def static_file(root, raw_path):
    """One decoding pass; no hidden files, listings, aliases, or symlinks."""
    try:
        path = unquote(raw_path, errors='strict')
        if not path.startswith('/') or '\\' in path or any(ord(c) < 32 for c in path):
            return None
        name = 'index.html' if path == '/' else path[1:]
        if name not in PUBLIC_FILES or any(part.startswith('.') for part in name.split('/')):
            return None
        candidate = root
        for part in name.split('/'):
            candidate = candidate / part
            if candidate.is_symlink():
                return None
        resolved = candidate.resolve(strict=True)
        if root.resolve() not in resolved.parents or not resolved.is_file():
            return None
        return resolved
    except (OSError, ValueError):
        return None


def canonical_origin(value):
    try:
        if not value or any(c.isspace() or ord(c) < 32 for c in value):
            return None
        parsed = urlsplit(value)
        if parsed.scheme not in ('http', 'https') or not parsed.hostname:
            return None
        if parsed.username is not None or parsed.password is not None or parsed.path or parsed.query or parsed.fragment:
            return None
        if parsed.port == 0:
            return None
        return (parsed.scheme, parsed.hostname.lower(), parsed.port or (443 if parsed.scheme == 'https' else 80))
    except ValueError:
        return None


def request_origin(httpd, authority):
    """Reject attacker-controlled Host names, including DNS rebinding names.

    Public HTTPS origins are configured explicitly; proxy headers cannot extend
    this allowlist. Loopback development uses only the actual listener port.
    """
    local_port = httpd.server_port
    origins = [('http', host, local_port) for host in ('127.0.0.1', 'localhost', '::1')]
    bound_host = httpd.server_address[0]
    if bound_host not in ('0.0.0.0', '::', ''):
        origins.append(('http', bound_host, local_port))
    origins.extend(filter(None, (canonical_origin(value) for value in getattr(httpd, 'public_origins', ()))))
    for origin in origins:
        if canonical_origin(origin[0] + '://' + authority) == origin:
            return origin
    return None
