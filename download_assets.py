"""Fetch pinned, permissively licensed runtime assets."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).parent / 'dist'
THREE = 'https://cdn.jsdelivr.net/npm/three@0.180.0/'
KAYKIT = 'https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0/672074b73ba276876a19e8816ecdc5241817ab47/'
FILES = {
    'vendor/three/addons/utils/SkeletonUtils.js': THREE + 'examples/jsm/utils/SkeletonUtils.js',
    'vendor/three/three.module.js': THREE + 'build/three.module.js',
    'vendor/three/three.core.js': THREE + 'build/three.core.js',
    'vendor/three/addons/loaders/GLTFLoader.js': THREE + 'examples/jsm/loaders/GLTFLoader.js',
    'vendor/three/addons/utils/BufferGeometryUtils.js': THREE + 'examples/jsm/utils/BufferGeometryUtils.js',
    'vendor/three/LICENSE': THREE + 'LICENSE',
    'assets/models/LICENSE.txt': KAYKIT + 'LICENSE.txt',
}
for name in ['Knight', 'Mage', 'Barbarian', 'Rogue', 'Rogue_Hooded']:
    FILES['assets/models/' + name + '.glb'] = KAYKIT + 'addons/kaykit_character_pack_adventures/Characters/gltf/' + name + '.glb'

SKELETONS = 'https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0/15b62b9bad122f72926c10fb14d622c73819fa54/'
FILES['assets/models/Skeletons-LICENSE.txt'] = SKELETONS + 'LICENSE.txt'
for name in ['Skeleton_Warrior', 'Skeleton_Mage', 'Skeleton_Minion', 'Skeleton_Rogue']:
    FILES['assets/models/' + name + '.glb'] = SKELETONS + 'addons/kaykit_character_pack_skeletons/Characters/gltf/' + name + '.glb'

def download(item):
    target, url = item
    data = urlopen(url, timeout=60).read()
    path = ROOT / target
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    return target, len(data)

if __name__ == '__main__':
    with ThreadPoolExecutor(max_workers=5) as pool:
        for name, size in pool.map(download, FILES.items()):
            print(name, size)
