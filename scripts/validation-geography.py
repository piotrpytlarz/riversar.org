"""Generate the validation base map from public-domain Natural Earth, 1:10m.

Usage: python3 scripts/validation-geography.py /path/to/three/natural-earth-zips
The directory should contain the following archives from https://naturalearth.s3.amazonaws.com/
    10m_cultural/ne_10m_admin_1_states_provinces.zip
    10m_physical/ne_10m_rivers_lake_centerlines.zip
    10m_physical/ne_10m_rivers_europe.zip
Tested with GeoPandas 1.1.3, Shapely 2.1.2, pyproj 3.7.2. No case data required.
"""

from hashlib import sha256
import json
from pathlib import Path
import sys

import geopandas as gpd
import shapely

SOURCES = {
    'admin_1_states_provinces': 'efc59726337323058f9446210adc96673179cd344e053666ee3d28cb58ba2b05',
    'rivers_lake_centerlines': 'ded71b01870855ccfe19b51f2ec14c9bb48fae23c0e9f3c11974d426433b5c38',
    'rivers_europe': 'c730ccb4cbe21c1f03d006de4032a0dc69ade342de941d10aa1facab59019dbf',
}
CRS = '+proj=laea +lat_0=50 +lon_0=20 +ellps=GRS80'
FRAME = shapely.box(-905000, -770000, 905000, 800000)
LANDS = ['DE-BE', 'DE-BB', 'DE-SN', 'DE-ST', 'DE-TH', 'DE-MV']
AREAS = ['PL', 'CZ', 'SK', 'AT', 'HU', 'RO', 'DE-E', 'LT']
RIVERS = ('Wisła Odra Warta Narew Bug San Dunajec Dunaj Łaba Wełtawa Morawa Wag Hron '
          'Cisa Drawa Mura Inn Soława Sprewa Niemen Wilia Marusza Aluta Seret Prut').split()


def read(name):
    archive = Path(sys.argv[1]) / f'ne_10m_{name}.zip'
    if sha256(archive.read_bytes()).hexdigest() != SOURCES[name]:
        raise ValueError(f'Unexpected Natural Earth version: {archive.name}')
    return gpd.read_file('zip://' + str(archive.resolve()), bbox=(3, 39, 37, 61)).to_crs(CRS)


def path(geometry):
    # Quantise the projected lines to half a CSS pixel at 720 × 624.
    if geometry.is_empty:
        return ''
    if geometry.geom_type == 'Polygon':
        return '' if geometry.area < 3e6 else path(geometry.exterior)
    if geometry.geom_type in ('LineString', 'LinearRing'):
        pts = [(round(720 + x / 1250), round(636 - y / 1250)) for x, y in geometry.coords]
        if geometry.is_ring:
            pts.pop()
        return 'M' + ' '.join(f'{x},{y}' for x, y in pts) + ('Z' if geometry.is_ring else '')
    return ''.join(path(piece) for piece in geometry.geoms)


def generate():
    boundaries = read('admin_1_states_provinces')
    eastern = boundaries.iso_3166_2.isin(LANDS)
    assert set(boundaries[eastern].iso_3166_2) == set(LANDS)
    boundaries.loc[eastern, 'iso_a2'] = 'DE-E'
    areas = boundaries.dissolve(by='iso_a2').geometry.intersection(FRAME)
    areas = areas[~areas.is_empty]
    # Joint simplification preserves common edges, e.g. CZ / PL and DE-E / DE.
    assert shapely.coverage_is_valid(areas.values)
    shapes = dict(zip(areas.index, map(path, shapely.coverage_simplify(areas.values, 2100))))
    result = {
        'regions': {code: shapes.pop(code) for code in AREAS},
        'land': ''.join(shapes.values()),
        'rivers': {},
    }
    sources = [read('rivers_lake_centerlines'), read('rivers_europe')]
    for name in RIVERS:
        # The lower Havel and Spree are a single axis in Natural Earth's Europe supplement.
        label = 'Sprewa / Hawela' if name == 'Sprewa' else name
        lines = [g for src in sources for g in src[src.name_pl == name].geometry]
        assert lines, name
        result['rivers'][label] = ''.join(path(g.intersection(FRAME).simplify(1200)) for g in lines)

    target = Path(__file__).resolve().parents[1] / 'dist/assets/validation-geography.js'
    target.write_text(
        '// Natural Earth, 1:10m · public domain · scripts/validation-geography.py\n'
        'window.riverSarGeography = ' + json.dumps(result, indent=2, ensure_ascii=False) + ';\n',
        encoding='utf-8',
    )


if __name__ == '__main__':
    generate()
