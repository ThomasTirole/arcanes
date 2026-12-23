// Allège les deux armes venues de Sketchfab (non versionnées : liens dans modes/fps/public/assets/LICENSE-*.txt).
// Usage : node prepare-armes-sketchfab.mjs <dossier awp dézippé> <dossier kerambit dézippé> <dossier de sortie>
// Paquets : @gltf-transform/core, /extensions, /functions, meshoptimizer
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, weld, simplify, flatten, join } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
const [AWP, KNIFE, OUT] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;
const tris = d => d.getRoot().listMeshes().flatMap(m => m.listPrimitives()).reduce((n, p) => n + p.getIndices().getCount() / 3, 0);
const bare = d => { for (const m of d.getRoot().listMeshes()) for (const p of m.listPrimitives()) for (const s of p.listSemantics()) if (!['POSITION', 'NORMAL', 'TEXCOORD_0'].includes(s)) p.setAttribute(s, null); };
{
  const d = await io.read(AWP + '/scene.gltf');
  for (const n of d.getRoot().listNodes()) n.setSkin(null);
  for (const k of d.getRoot().listSkins()) k.dispose();
  for (const m of d.getRoot().listMeshes()) for (const p of m.listPrimitives()) if (p.getMaterial().getName() === 'M_Red_dot') p.dispose();
  for (const m of d.getRoot().listMaterials()) if (m.getName() === 'M_AntiqueWhite') { m.setExtension('KHR_materials_transmission', null).setAlphaMode('OPAQUE').setBaseColorFactor([0.05, 0.12, 0.2, 1]); }
  bare(d); for (const m of d.getRoot().listMeshes()) for (const p of m.listPrimitives()) p.setAttribute('TEXCOORD_0', null);
  await d.transform(prune(), flatten(), join(), weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.4, error: 0.002 }), prune());
  console.log('awp', tris(d)); await io.write(OUT + '/awp.glb', d);
}
{
  const d = await io.read(KNIFE + '/scene.gltf');
  for (const n of d.getRoot().listNodes()) n.setSkin(null);
  for (const k of d.getRoot().listSkins()) k.dispose();
  for (const a of d.getRoot().listAnimations()) a.dispose();
  for (const m of d.getRoot().listMeshes()) for (const p of m.listPrimitives()) for (const k of p.listSemantics()) if (k !== 'POSITION') p.setAttribute(k, null);
  for (const m of d.getRoot().listMaterials()) m.setBaseColorTexture(null).setNormalTexture(null).setMetallicRoughnessTexture(null);
  await d.transform(prune(), dedup(), flatten(), join(), weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.004, error: 0.01 }), prune());
  // lame en acier, manche noir : deux matières unies, séparées à la garde
  const prim = d.getRoot().listMeshes()[0].listPrimitives()[0], pos = prim.getAttribute('POSITION'), idx = prim.getIndices().getArray();
  const parts = [[], []], v = [0, 0, 0];
  for (let i = 0; i < idx.length; i += 3) { let x = 0; for (let k = 0; k < 3; k++) x += pos.getElement(idx[i + k], v)[0] / 3; parts[x < -0.216 ? 0 : 1].push(idx[i], idx[i + 1], idx[i + 2]); }
  const buf = d.getRoot().listBuffers()[0], mesh = d.getRoot().listMeshes()[0];
  const mk = (n, c) => d.createMaterial(n).setBaseColorFactor([...c, 1]).setMetallicFactor(0);
  const mats = [mk('lame', [0.5, 0.53, 0.56]), mk('manche', [0.022, 0.02, 0.02])];
  parts.forEach((a, i) => mesh.addPrimitive(d.createPrimitive().setAttribute('POSITION', pos).setIndices(d.createAccessor().setType('SCALAR').setArray(new Uint16Array(a)).setBuffer(buf)).setMaterial(mats[i])));
  prim.dispose(); await d.transform(prune());
  console.log('karambit', tris(d)); await io.write(OUT + '/karambit.glb', d);
}
