# Objetos 3D da Zemana, modelados por medida e renderizados no Cycles.
# Uso: node scripts/objetos-3d/renderizar.mjs (chama este arquivo no Blender).
import math, random, sys
import bmesh, bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Euler, Vector

TEX, OUT, SAMPLES, SIZE, *NAMES = sys.argv[sys.argv.index("--") + 1 :]
ROXO, VIVO, AMARELO = "#2a0081", "#5b2ee0", "#f5c700"


def rgb(h):
    c = [int(h[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c] + [1]


# ---------- materiais ----------
def mat(color, metal=0.0, rough=0.4, coat=0.0, bump=None, tex=None, emit=0.0, glass=False, vary=0.0, spec=0.5):
    m = bpy.data.materials.new("m")
    m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links
    p = next(n for n in N if n.type == "BSDF_PRINCIPLED")
    S = p.inputs
    S["Base Color"].default_value = rgb(color)
    S["Metallic"].default_value = metal
    S["Roughness"].default_value = rough
    S["Coat Weight"].default_value = coat
    S["Coat Roughness"].default_value = 0.04
    S["Specular IOR Level"].default_value = spec
    if glass:
        # Vidro fino: some onde não reflete, para não escurecer o que está atrás.
        S["Alpha"].default_value = 0.03
        S["Specular IOR Level"].default_value = 0.8
    if tex:
        t = N.new("ShaderNodeTexImage")
        t.image = bpy.data.images.load(f"{TEX}/{tex}.png", check_existing=True)
        if emit:
            S["Base Color"].default_value = (0, 0, 0, 1)
            L.new(t.outputs[0], S["Emission Color"])
            S["Emission Strength"].default_value = emit
        else:
            L.new(t.outputs[0], S["Base Color"])
    if bump or vary:
        co = N.new("ShaderNodeTexCoord")
        mp = N.new("ShaderNodeMapping")
        L.new(co.outputs["Object"], mp.inputs[0])
    if bump:
        kind, scale, strength, *stretch = bump
        if stretch:
            mp.inputs["Scale"].default_value = stretch[0]
        if kind == "couro":
            n = N.new("ShaderNodeTexVoronoi")
            n.feature = "SMOOTH_F1"
        else:
            n = N.new("ShaderNodeTexNoise")
            n.inputs["Detail"].default_value = 8
        n.inputs["Scale"].default_value = scale
        L.new(mp.outputs[0], n.inputs["Vector"])
        b = N.new("ShaderNodeBump")
        b.inputs["Strength"].default_value = strength
        b.inputs["Distance"].default_value = 0.02
        L.new(n.outputs[0], b.inputs["Height"])
        L.new(b.outputs[0], S["Normal"])
    if vary:
        # Marcas de uso: o brilho nunca é igual na peça toda.
        n = N.new("ShaderNodeTexNoise")
        n.inputs["Scale"].default_value = 2.2
        n.inputs["Detail"].default_value = 6
        r = N.new("ShaderNodeMapRange")
        r.inputs["From Min"].default_value, r.inputs["From Max"].default_value = 0.3, 0.7
        r.inputs["To Min"].default_value = max(0.02, rough - vary)
        r.inputs["To Max"].default_value = rough + vary
        L.new(co.outputs["Object"], n.inputs["Vector"])
        L.new(n.outputs[0], r.inputs[0])
        L.new(r.outputs[0], S["Roughness"])
    return m


def ouro(rough=0.2):
    return mat("#ffcb62", 1, rough, vary=0.07)


def aco(rough=0.18):
    return mat("#cfd0d6", 1, rough, vary=0.07)


# ---------- formas (de frente para +Z) ----------
def add(mesh, m, bevel=0.0, seg=5, loc=(0, 0, 0), rot=(0, 0, 0), angle=35):
    o = bpy.data.objects.new("o", mesh)
    bpy.context.collection.objects.link(o)
    if hasattr(mesh, "polygons"):
        mesh.shade_smooth()
        if not bevel:
            mesh.set_sharp_from_angle(angle=math.radians(angle))
    o.data.materials.append(m)
    o.location, o.rotation_euler = loc, rot
    if bevel:
        b = o.modifiers.new("b", "BEVEL")
        b.width, b.segments, b.limit_method = bevel, seg, "ANGLE"
        b.angle_limit = math.radians(30)
        b.harden_normals = True
    return o


def rrect(w, h, r, n=10):
    pts = []
    for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (r - w / 2, h / 2 - r, 90), (r - w / 2, r - h / 2, 180), (w / 2 - r, r - h / 2, 270)):
        for i in range(n + 1):
            a = math.radians(a0 + 90 * i / n)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def solid(pts, d, m, z=0.0, **k):
    """Contorno 2D com espessura; a base fica em z e o topo em z + d. A face leva UV."""
    bm = bmesh.new()
    top = bm.faces.new([bm.verts.new((x, y, z + d)) for x, y in pts])
    if d:
        r = bmesh.ops.extrude_face_region(bm, geom=[top])
        bmesh.ops.translate(bm, vec=(0, 0, -d), verts=[v for v in r["geom"] if isinstance(v, bmesh.types.BMVert)])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    uv = bm.loops.layers.uv.new()
    for f in bm.faces:
        for l in f.loops:
            l[uv].uv = ((l.vert.co.x - min(xs)) / (max(xs) - min(xs)), (l.vert.co.y - min(ys)) / (max(ys) - min(ys)))
    me = bpy.data.meshes.new("s")
    bm.to_mesh(me)
    return add(me, m, **k)


def box(w, h, d, r, m, bevel=0.03, z=0.0, **k):
    return solid(rrect(w, h, r), d, m, z=z, bevel=bevel, **k)


def surface(fn, nu, nv, m, closed=False, **k):
    """Superfície fn(u, v) com UV; serve para folha curva e torneado."""
    vs = [fn(i / nu, j / nv) for j in range(nv + 1) for i in range(nu + 1)]
    fs = [(j * (nu + 1) + i, j * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i) for j in range(nv) for i in range(nu)]
    me = bpy.data.meshes.new("f")
    me.from_pydata(vs, [], fs)
    uv = me.uv_layers.new()
    for l in me.loops:
        i, j = l.vertex_index % (nu + 1), l.vertex_index // (nu + 1)
        uv.data[l.index].uv = (i / nu, j / nv)
    if closed:
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
    return add(me, m, **k)


def lathe(prof, m, n=128, **k):
    """Perfil (raio, z) girado em volta de Z."""
    c = len(prof) - 1

    def f(u, v):
        r, z = prof[round(v * c)]
        return (r * math.cos(u * math.tau), r * math.sin(u * math.tau), z)

    return surface(f, n, c, m, closed=True, **k)


def arc(cx, cz, r, a0, a1, n=12):
    return [(max(0, cx + r * math.cos(math.radians(a0 + (a1 - a0) * i / n))), cz + r * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]


def tube(pts, r, m, closed=False, res=10, **k):
    c = bpy.data.curves.new("c", "CURVE")
    c.dimensions, c.bevel_depth, c.bevel_resolution, c.use_fill_caps = "3D", r, res, True
    s = c.splines.new("POLY")
    s.points.add(len(pts) - 1)
    for p, q in zip(s.points, pts):
        p.co = (*q, 1)
    s.use_cyclic_u, s.use_smooth = closed, True
    return add(c, m, **k)


def text(t, size, d, m, font="georgiab.ttf", bevel=0.012, **k):
    c = bpy.data.curves.new("t", "FONT")
    c.body, c.size, c.extrude, c.bevel_depth, c.bevel_resolution = t, size, d, bevel, 4
    c.font = bpy.data.fonts.load(f"C:/Windows/Fonts/{font}", check_existing=True)
    c.align_x, c.align_y = "CENTER", "CENTER"
    return add(c, m, **k)


def group(objs, loc=(0, 0, 0), rot=(0, 0, 0)):
    e = bpy.data.objects.new("g", None)
    bpy.context.collection.objects.link(e)
    for o in objs:
        o.parent = e
    e.location, e.rotation_euler = loc, rot
    return e


def novos(fn):
    antes = set(bpy.data.objects)
    fn()
    return [o for o in bpy.data.objects if o not in antes and not o.parent]


rad = math.radians


# ---------- objetos ----------
def espiral(w, y, z, r, m, n):
    for i in range(n):
        x = -w / 2 + w * (i + 0.5) / n
        for dx in (-0.022, 0.022):
            tube([(x + dx, y + r * math.cos(t * math.tau / 40), z + r * math.sin(t * math.tau / 40)) for t in range(40)], 0.014, m, closed=True, res=5)


def caderno():
    random.seed(4)
    papel = mat("#efe9da", rough=0.85, bump=("ruido", 60, 0.12))
    box(3.2, 4.45, 0.07, 0.14, mat("#1b1626", rough=0.55, bump=("couro", 70, 0.25)), z=0, bevel=0.02)
    for i in range(16):
        box(3.04, 4.28, 0.012, 0.08, papel, z=0.08 + i * 0.017, bevel=0, loc=(random.uniform(-0.012, 0.012), random.uniform(-0.014, 0.014), 0), rot=(0, 0, random.uniform(-0.003, 0.003)))

    def folha(u, v):
        x, y = (u - 0.5) * 3.04, (v - 0.5) * 4.28
        canto = max(0, (1 - u) * 0.0 + u * 0.9 + (1 - v) * 1.1 - 1.5)
        return (x - 0.25 * canto**2, y + 0.25 * canto**2, 0.365 + 1.5 * canto**2 + 0.012 * math.sin(u * 5 + v * 3) + 0.03 * v**4)

    surface(folha, 60, 80, mat("#ffffff", rough=0.8, tex="pagina", bump=("ruido", 60, 0.1)))
    espiral(2.9, 2.13, 0.2, 0.26, mat("#15121c", 1, 0.3), 15)

    def caneta():
        corpo = mat("#17141f", rough=0.22, coat=1)
        lathe([(0, 0), (0.02, 0.0), (0.03, 0.06), (0.075, 0.34), (0.095, 0.42)], ouro(0.16))
        lathe([(0.095, 0.42), (0.115, 0.6), (0.12, 1.0), (0.12, 1.85)], corpo)
        lathe([(0.12, 1.85), (0.135, 1.86), (0.135, 1.95), (0.12, 1.96)], ouro(0.16))
        lathe([(0.12, 1.96), (0.12, 3.05), (0.1, 3.14), (0.05, 3.17), (0, 3.17)], corpo)
        lathe([(0, 3.1), (0.045, 3.1), (0.045, 3.36), (0.03, 3.39), (0, 3.39)], ouro(0.16))
        box(0.07, 0.95, 0.03, 0.03, ouro(0.16), bevel=0.01, loc=(0, 0.16, 2.6), rot=(rad(90), 0, 0))

    group(novos(caneta), loc=(-0.35, -1.72, 0.53), rot=(rad(-90), 0, rad(-62)))
    return (-28, 24, 9)


def mobile():
    corpo = mat("#4a3a78", 1, 0.32, bump=("ruido", 14, 0.03), vary=0.05)
    box(2.12, 4.42, 0.24, 0.38, corpo, bevel=0.06)
    box(2.02, 4.32, 0.02, 0.34, mat("#050507", rough=0.05, coat=1), z=0.235, bevel=0.012)
    # A tela acende e o vidro por cima reflete o estúdio.
    solid(rrect(1.94, 4.24, 0.3), 0, mat("#000000", rough=0.06, tex="tela", emit=0.95, spec=0.12), z=0.258)
    for y, h in ((0.95, 0.5), (0.3, 0.5)):
        box(0.1, h, 0.07, 0.034, corpo, bevel=0.015, z=0.08, loc=(-1.05, y, 0))
    box(0.1, 0.72, 0.07, 0.034, corpo, bevel=0.015, z=0.08, loc=(1.05, 0.55, 0))
    for y in (1.7, -1.7):
        for x in (-1.0601, 1.0601):
            box(0.004, 0.05, 0.2, 0.001, mat("#8b7cc0", rough=0.5), bevel=0, z=0.02, loc=(x, y, 0))
    return (-14, 30, 7)


def calender():
    papel = mat("#f3efe6", rough=0.85, bump=("ruido", 60, 0.1))
    capa = mat(ROXO, rough=0.5, bump=("couro", 80, 0.15))
    a = rad(17)

    def lado():
        box(4.2, 3.4, 0.07, 0.06, capa, bevel=0.015)
        random.seed(2)
        for i in range(12):
            box(4.08, 3.24, 0.01, 0.04, papel, z=0.075 + i * 0.014, bevel=0, loc=(random.uniform(-0.012, 0.012), 0.03 + random.uniform(-0.01, 0.01), 0))

        def folha(u, v):
            t = max(0, u * 0.9 + (1 - v) - 1.45)
            return ((u - 0.5) * 4.08 - 0.3 * t**2, (v - 0.5) * 3.2 + 0.03, 0.25 + 1.6 * t**2 + 0.012 * math.sin(u * 4))

        surface(folha, 60, 50, mat("#ffffff", rough=0.7, tex="mes", bump=("ruido", 60, 0.08)))

    h = 1.7
    group(novos(lado), loc=(0, 0, h * math.sin(a)), rot=(-a, 0, 0))
    group([box(4.2, 3.4, 0.07, 0.06, capa, bevel=0.015)], loc=(0, 0, -h * math.sin(a) - 0.05), rot=(a, 0, 0))
    box(4.2, 2 * h * math.sin(a) * 2, 0.06, 0.05, capa, bevel=0.015, loc=(0, -h * math.cos(a), 0), rot=(rad(90), 0, 0))
    espiral(3.8, h * math.cos(a) - 0.02, 0.06, 0.24, ouro(0.2), 17)
    return (13, -30, 0)


def clock():
    laca = mat("#3d12b8", rough=0.25, coat=1)
    o = ouro(0.14)
    lathe([(0, -0.55), (1.2, -0.55)] + arc(1.3, -0.35, 0.2, -90, 0) + [(1.5, 0.3), (1.5, 0.4)], laca)
    lathe(arc(1.47, 0.4, 0.11, -90, 270, 40), o)
    lathe([(1.36, 0.4), (1.3, 0.3), (1.28, 0.28)], o)
    solid([(1.36 * math.cos(t * math.tau / 96), 1.36 * math.sin(t * math.tau / 96)) for t in range(96)], 0, mat("#ffffff", rough=0.6, tex="hora"), z=0.29)
    preto = mat("#17121f", rough=0.6, spec=0.2)
    for ang, l, w, z in ((-52, 0.72, 0.1, 0.33), (60, 1.02, 0.07, 0.355)):
        solid([(-w / 2, -0.2), (w / 2, -0.2), (w * 0.62, l * 0.7), (0, l), (-w * 0.62, l * 0.7)], 0.018, preto, z=z, rot=(0, 0, rad(-ang)))
    solid([(-0.014, -0.3), (0.014, -0.3), (0.008, 1.08), (-0.008, 1.08)], 0.01, mat("#d33a2c", rough=0.3), z=0.385, rot=(0, 0, rad(-150)))
    lathe([(0.075, 0.3), (0.075, 0.4), (0.05, 0.42), (0, 0.425)], o)
    lathe([(1.4 * math.cos(rad(t)), 0.42 + 0.2 * math.sin(rad(t))) for t in range(0, 91, 6)], mat("#ffffff", rough=0.02, glass=True))
    for s in (-1, 1):
        def sino():
            lathe([(0.66, -0.03), (0.68, 0)] + arc(0, 0, 0.66, 3, 90, 24) + [], o)
            lathe([(0, 0), (0.62, 0.0)], mat("#6b4a12", 1, 0.4))
            lathe([(0.07, 0.6), (0.07, 0.76), (0.11, 0.78), (0.11, 0.84), (0.06, 0.88), (0, 0.89)], o)
            lathe([(0.07, 0.05), (0.07, -0.5)], aco())
        e = group(novos(sino), loc=(s * 0.93, 1.5, 0), rot=(rad(-90), 0, 0))
        g = group([e])
        e.rotation_euler = Euler((rad(-90), 0, 0)).to_matrix().to_euler()
        g.rotation_euler = (0, 0, rad(-s * 12))
        p = lathe([(0, 0), (0.05, 0.0), (0.085, 0.08), (0.11, 0.6), (0.12, 0.75), (0, 0.76)], o)
        p.location, p.rotation_euler = (s * 1.18, -1.82, 0), Vector((-s * 0.42, 1, 0)).to_track_quat("Z", "Y").to_euler()
    tube([(0, 1.4, 0), (0, 2.02, 0)], 0.035, aco())
    lathe([(0, -0.16), (0.12, -0.16), (0.13, -0.13), (0.13, 0.13), (0.12, 0.16), (0, 0.16)], aco(), loc=(0, 2.05, 0), rot=(0, rad(90), 0))
    tube([(1.4 * math.cos(rad(t)), 2.1 + 0.72 * math.sin(rad(t)), 0) for t in range(0, 181, 4)], 0.05, o)
    return (-8, 26, -5)


def elo(m):
    L, R = 0.85, 0.72
    pts = [(R * math.cos(rad(t)), L + R * math.sin(rad(t)), 0) for t in range(0, 181, 5)] + [(R * math.cos(rad(t)), -L + R * math.sin(rad(t)), 0) for t in range(180, 361, 5)]
    return tube(pts, 0.25, m, closed=True, res=16)


def link():
    group([elo(aco(0.16))], loc=(0, 1.08, 0), rot=(0, rad(38), 0))
    group([elo(mat("#6a3cf0", 1, 0.2, vary=0.06))], loc=(0, -1.08, 0), rot=(0, rad(-52), 0))
    return (-12, 14, -48)


def tick():
    o = ouro(0.13)
    lathe([(0, 0), (1.55, 0)] + arc(1.55, 0.13, 0.13, -90, 90) + [(1.46, 0.26), (1.42, 0.2), (0, 0.2)], o)
    lathe([(1.41, 0.2), (1.4, 0.225), (0, 0.235)], mat("#3a0ca8", rough=0.12, coat=1))
    lathe(arc(1.22, 0.235, 0.022, 0, 180, 8), o)
    pts = [(x * 1.18, y * 1.18 - 0.06) for x, y in ((-0.78, 0.02), (-0.54, 0.26), (-0.2, -0.08), (0.56, 0.68), (0.8, 0.44), (-0.2, -0.56))]
    solid(pts, 0.13, o, z=0.2, bevel=0.04, seg=6)
    return (-20, 30, 6)


def star():
    bm = bmesh.new()
    anel = [bm.verts.new(((1.7 if i % 2 == 0 else 0.76) * math.sin(i * math.pi / 5), (1.7 if i % 2 == 0 else 0.76) * math.cos(i * math.pi / 5), 0)) for i in range(10)]
    for z in (0.52, -0.52):
        c = bm.verts.new((0, 0, z))
        for i in range(10):
            bm.faces.new((c, anel[i], anel[(i + 1) % 10]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("e")
    bm.to_mesh(me)
    ob = add(me, ouro(0.16), bevel=0.03, seg=4)
    ob.modifiers[0].angle_limit = rad(12)
    return (-12, 26, 8)


def moeda():
    o, p = ouro(0.2), aco(0.22)
    n = 900
    # Serrilha da borda: o raio oscila só na lateral.
    prof = [(0, 0), (1.3, 0), (1.42, 0.0), (1.45, 0.03), (1.45, 0.19), (1.42, 0.22), (1.33, 0.22), (1.3, 0.18), (1.0, 0.18)]

    def f(u, v):
        r, z = prof[round(v * 8)]
        if r == 1.45:
            r -= 0.014 * (0.5 + 0.5 * math.cos(u * math.tau * 150))
        return (r * math.cos(u * math.tau), r * math.sin(u * math.tau), z)

    surface(f, n, 8, o, closed=True)
    lathe([(1.0, 0.18), (0.985, 0.165), (0.97, 0.175), (0, 0.175)], p)
    text("R$", 1.05, 0.03, p, loc=(0, 0.0, 0.185))
    for i in range(60):
        a = i * math.tau / 60
        lathe(arc(0, 0, 0.028, 0, 90, 5), o, n=10, loc=(1.15 * math.cos(a), 1.15 * math.sin(a), 0.18))


def dollar():
    random.seed(3)
    for i in range(4):
        giro = group(novos(moeda), rot=(0, 0, random.uniform(0, 6)))
        group([giro], loc=(random.uniform(-0.13, 0.13) + 0.35, -1.6 + i * 0.225, random.uniform(-0.09, 0.09) - 0.4), rot=(rad(-90), 0, 0))
    group(novos(moeda), loc=(0.3, 0.72, -0.35), rot=(rad(-12), rad(16), rad(6)))
    return (22, -14, 0)


def money():
    random.seed(5)
    papel = mat("#ddd6ee", rough=0.8)
    for i in range(34):
        fim = i == 33
        f = 0.05 if i % 3 else 0.09
        d = (random.uniform(-f, f), random.uniform(-0.03, 0.03), 0)
        k = random.uniform(-0.008, 0.008)
        z = i * 0.0205

        def nota(u, v, z=z, fim=fim):
            # A cinta aperta o meio e as pontas abrem.
            x = (u - 0.5) * 3.9
            return (x, (v - 0.5) * 1.77, (z - 0.34) * (0.86 + 0.14 * min(1, abs(x)) ** 2 + 0.03 * abs(x) ** 2) + 0.012 * math.sin(x * 2 + z * 30))

        surface(nota, 60, 4, mat("#ffffff", rough=0.75, tex="nota") if i > 30 or i % 4 == 0 else papel, loc=d, rot=(0, 0, k))
    cinta = mat(AMARELO, rough=0.6, bump=("ruido", 60, 0.1))
    s = box(1.84, 0.68, 0.72, 0.06, cinta, bevel=0.02, rot=(rad(90), 0, rad(90)), loc=(-0.36, 0, 0.0))
    return (-46, 0, 20)


def wallet():
    random.seed(8)
    couro = mat("#3b1590", rough=0.42, bump=("couro", 34, 0.55), vary=0.08)
    dentro = mat("#22094f", rough=0.6, bump=("couro", 40, 0.4))
    linha = mat("#e9b912", rough=0.7)
    box(3.7, 2.7, 0.2, 0.2, couro, bevel=0.07, seg=8, z=-0.32)
    box(3.5, 2.5, 0.16, 0.14, dentro, bevel=0.03, z=-0.1)
    box(3.7, 2.62, 0.2, 0.2, couro, bevel=0.08, seg=8, z=0.08, loc=(0, -0.04, 0))
    solid(rrect(3.3, 1.5, 0.03), 0.012, mat("#ffffff", rough=0.75, tex="nota"), z=0.02, loc=(0.02, 0.95, 0), rot=(0, 0, 0.012))
    solid(rrect(3.3, 1.5, 0.03), 0.012, mat("#ffffff", rough=0.75, tex="nota"), z=-0.02, loc=(-0.05, 1.08, 0), rot=(0, 0, -0.02))
    box(2.3, 1.45, 0.03, 0.12, mat(AMARELO, rough=0.25, coat=0.8), bevel=0.01, z=0.045, loc=(-0.35, 0.82, 0))
    # Costura: um ponto de linha por vez, meio afundado no couro.
    c = rrect(3.44, 2.36, 0.12, 6)
    per = []
    for a, b in zip(c, c[1:] + c[:1]):
        a, b = Vector(a), Vector(b)
        k = max(1, round((b - a).length / 0.02))
        per += [a.lerp(b, i / k) for i in range(k)]
    for i in range(0, len(per) - 5, 7):
        a, b = per[i], per[i + 5]
        tube([(a.x, a.y - 0.04, 0.278), (*((a + b) / 2 - Vector((0, 0.04))), 0.296), (b.x, b.y - 0.04, 0.278)], 0.017, linha, res=4)
    box(1.15, 0.72, 0.09, 0.3, couro, bevel=0.035, seg=6, z=0.27, loc=(1.42, -0.04, 0))
    lathe([(0.2, 0), (0.2, 0.03)] + arc(0.14, 0.03, 0.06, 0, 90, 8) + [(0.12, 0.075), (0, 0.07)], ouro(0.14), loc=(1.18, -0.04, 0.36))
    return (-16, 26, 5)


OBJETOS = dict(caderno=caderno, mobile=mobile, calender=calender, clock=clock, link=link, tick=tick, star=star, dollar=dollar, money=money, wallet=wallet)


# ---------- estúdio ----------
def luz(loc, w, h, power, color="#ffffff"):
    l = bpy.data.lights.new("l", "AREA")
    l.shape, l.size, l.size_y, l.energy, l.color = "RECTANGLE", w, h, power, rgb(color)[:3]
    o = bpy.data.objects.new("l", l)
    bpy.context.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (-Vector(loc)).to_track_quat("-Z", "Y").to_euler()


def render(nome):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    rx, ry, rz = OBJETOS[nome]()
    raiz = group([o for o in bpy.data.objects if not o.parent], rot=(rad(rx), rad(ry), rad(rz)))

    w = bpy.data.worlds.new("w")
    s.world = w
    w.use_nodes = True
    N, L = w.node_tree.nodes, w.node_tree.links
    # Céu do estúdio: claro em cima, escuro embaixo; é o que dá volume ao metal.
    co, sep, ramp = N.new("ShaderNodeTexCoord"), N.new("ShaderNodeSeparateXYZ"), N.new("ShaderNodeValToRGB")
    L.new(co.outputs["Generated"], sep.inputs[0])
    mr = N.new("ShaderNodeMapRange")
    mr.inputs["From Min"].default_value = -1
    L.new(sep.outputs["Y"], mr.inputs[0])
    L.new(mr.outputs[0], ramp.inputs[0])
    ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = (0.2, 0.18, 0.24, 1), (0.95, 0.94, 0.96, 1)
    bg = next(n for n in N if n.type == "BACKGROUND")
    L.new(ramp.outputs[0], bg.inputs[0])
    bg.inputs[1].default_value = 0.7
    luz((-6, 7, 7), 5, 5, 900, "#fff8ee")
    luz((8, 1, 3), 1.6, 8, 420, "#f1ecff")
    luz((0, 5, -7), 7, 2, 500, "#d9ccff")
    luz((-1, -5, 9), 6, 3, 130)

    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    s.collection.objects.link(cam)
    s.camera = cam
    cam.data.lens = 85
    s.render.resolution_x = s.render.resolution_y = int(SIZE)
    # Enquadra pelo que a câmera vê de fato.
    cam.location = (0, 0, 14)
    for _ in range(6):
        bpy.context.view_layer.update()
        dg = bpy.context.evaluated_depsgraph_get()
        P = []
        for o in bpy.data.objects:
            if o.type in {"MESH", "CURVE", "FONT"}:
                e = o.evaluated_get(dg)
                me = e.to_mesh()
                P += [world_to_camera_view(s, cam, e.matrix_world @ v.co) for v in list(me.vertices)[:: max(1, len(me.vertices) // 3000)]]
                e.to_mesh_clear()
        xs, ys = [p.x for p in P], [p.y for p in P]
        k = max(max(xs) - min(xs), max(ys) - min(ys))
        larg = 36 / 85 * cam.location.z
        cam.location.x += ((max(xs) + min(xs)) / 2 - 0.5) * larg
        cam.location.y += ((max(ys) + min(ys)) / 2 - 0.5) * larg
        cam.location.z *= k / 0.95

    r = s.render
    r.engine, r.film_transparent = "CYCLES", True
    s.cycles.samples, s.cycles.use_denoising, s.cycles.denoiser = int(SAMPLES), True, "OPENIMAGEDENOISE"
    s.cycles.use_adaptive_sampling, s.cycles.adaptive_threshold = True, 0.02
    s.cycles.max_bounces, s.cycles.sample_clamp_indirect = 8, 6
    r.threads_mode, r.threads = "FIXED", 3
    s.view_settings.view_transform = "Khronos PBR Neutral"
    r.image_settings.file_format, r.image_settings.color_mode = "PNG", "RGBA"
    r.filepath = f"{OUT}/{nome}.png"
    bpy.ops.render.render(write_still=True)


for nome in NAMES or OBJETOS:
    render(nome)
    print("PRONTO", nome, flush=True)
