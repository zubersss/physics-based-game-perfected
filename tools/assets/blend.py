"""Small helpers shared by the asset scripts. Runs on Blender as a Python module (pip install bpy)."""
import json, math, os, random, sys
import bpy
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
RAW = os.path.join(ROOT, "assets", "raw")
WORK = os.path.join(RAW, "work")          # things made on the way, not committed
OUT = os.path.join(ROOT, "public", "maps", "autumn")
os.makedirs(WORK, exist_ok=True); os.makedirs(OUT, exist_ok=True)


def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    w = bpy.data.worlds.new("world"); w.use_nodes = True; sc.world = w
    w.node_tree.nodes["Background"].inputs[0].default_value = (0, 0, 0, 1)
    r = sc.render; r.engine = "CYCLES"; r.threads_mode = "AUTO"
    sc.cycles.use_denoising = False; sc.cycles.transparent_max_bounces = 64
    sc.view_settings.view_transform = "Raw"; sc.view_settings.look = "None"
    sc.display_settings.display_device = "sRGB"
    return sc


def append(path, names):
    """Bring named objects out of another .blend, with their textures."""
    with bpy.data.libraries.load(path, link=False) as (src, dst):
        dst.objects = [n for n in src.objects if n in names] if not callable(names) else [n for n in src.objects if names(n)]
    base = os.path.dirname(path)
    for im in bpy.data.images:
        if im.source == "FILE" and not os.path.exists(bpy.path.abspath(im.filepath)):
            p = os.path.join(base, "textures", os.path.basename(im.filepath.replace("\\", "/")))
            if os.path.exists(p): im.filepath = p
    return dst.objects


def image_of(material, words):
    """The first image in a material whose file name holds one of the words."""
    for n in material.node_tree.nodes:
        if n.type == "TEX_IMAGE" and n.image and any(w in os.path.basename(n.image.filepath).lower() for w in words):
            return bpy.path.abspath(n.image.filepath)
    return None


def load(path, colour=True):
    im = bpy.data.images.load(path, check_existing=True)
    im.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    return im


def flat_material(name, what, colour=None, alpha=None, normal=None):
    """Shows one thing about a surface as plain light: its 'colour', 'normal' or 'ao'."""
    m = bpy.data.materials.new(name); m.use_nodes = True
    t = m.node_tree; N, L = t.nodes, t.links; N.clear()
    out = N.new("ShaderNodeOutputMaterial"); em = N.new("ShaderNodeEmission")
    if what == "colour":
        if isinstance(colour, str): c = N.new("ShaderNodeTexImage"); c.image = load(colour); L.new(c.outputs[0], em.inputs[0])
        else: em.inputs[0].default_value = (*colour, 1)
    elif what == "normal":
        if normal:
            i = N.new("ShaderNodeTexImage"); i.image = load(normal, False)
            g = N.new("ShaderNodeNormalMap"); L.new(i.outputs[0], g.inputs["Color"]); src = g.outputs[0]
        else: src = N.new("ShaderNodeNewGeometry").outputs["Normal"]
        a = N.new("ShaderNodeVectorMath"); a.operation = "MULTIPLY_ADD"; a.inputs[1].default_value = a.inputs[2].default_value = (.5, .5, .5)
        L.new(src, a.inputs[0]); L.new(a.outputs[0], em.inputs[0])
    else:
        ao = N.new("ShaderNodeAmbientOcclusion"); ao.inputs["Distance"].default_value = .25; ao.samples = 4
        L.new(ao.outputs["AO"], em.inputs[0])
    if alpha:
        a = N.new("ShaderNodeTexImage"); a.image = load(alpha, False)
        gt = N.new("ShaderNodeMath"); gt.operation = "GREATER_THAN"; gt.inputs[1].default_value = .45
        L.new(a.outputs["Color"], gt.inputs[0])
        tr = N.new("ShaderNodeBsdfTransparent"); mx = N.new("ShaderNodeMixShader")
        L.new(gt.outputs[0], mx.inputs[0]); L.new(tr.outputs[0], mx.inputs[1]); L.new(em.outputs[0], mx.inputs[2]); L.new(mx.outputs[0], out.inputs[0])
    else: L.new(em.outputs[0], out.inputs[0])
    return m


def ortho(sc, width, w, h, loc, rot):
    c = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(c); sc.camera = c
    c.data.type = "ORTHO"; c.data.ortho_scale = width; c.data.clip_end = 1000; c.location = loc; c.rotation_euler = rot
    sc.render.resolution_x, sc.render.resolution_y = w, h; sc.render.film_transparent = True
    sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_mode = "RGBA"; sc.render.image_settings.color_depth = "8"
    return c


def shoot(sc, path, samples, srgb):
    sc.cycles.samples = samples
    sc.view_settings.view_transform = "Standard" if srgb else "Raw"
    sc.render.filepath = path; bpy.ops.render.render(write_still=True)
