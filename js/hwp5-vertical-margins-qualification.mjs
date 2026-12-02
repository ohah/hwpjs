// Exact low-level-qualified engine only. Hash lookup is metadata, never module authority.
// The only issuer compiles an owned copy of these exact bytes. No registration API.
const artifacts = new Map([
  ['e8c4676c862dd8cdc59acb6c3b0658d7100b0e5d1ecc592e9095729b64f419a5', 5577426],
  ['d252ac5a853fdd185aa31ee5445f985d358a04be0c0dcee1be527ae49f8929a9', 5577841],
  ['1600ead7c4bc75f9094901b44464678790cb9e41fc6d972532bbbeab17c247b7', 5593551],
  ['16d0a7c9109c511a4f17dcd050dd69c1537979f98c090cf7e437b06908b87a35', 5596000],
  ['27cfcdf7f0df6553dee30f87e41360839986f08f4e51d66d7d5143f4ac25049c', 5618104],
  ['450dfba8b9733637c2cb47766a4d1d41e3ef96c79251309e51a946f297041878', 5624258],
  ['1abb11ee1f1b91553479cde3e6713628fbc4dc91b60bc7eacffa92ad104ecc50', 5672476],
  ['773e3f117c141464cd069e8915e6e02d15604eebd04f36483a903c02337fde9a', 5699237],
  ['858c1dac8c9fda5e28d9eb2a5b50ac07be731d5963937a153b9a89dc667d7dcc', 5699361],
  ['5f98f685e8017159588169739febb13760b8439ccb21b2d1d08e64f88b0ab077', 5699849],
  ['5da71f4d77c562fb37b5fef09aa7f3cf1ec30ac4bfd768ff27727105a976e740', 5701025],
  ['f883b39b14f9c9580cc58e182f7a9ddc2a05bd5c6aa283da0472c8e378c3b463', 5701115],
  ['3ab19ae617ee840acef3bcbc5043f0a7447cb2b7fd1a89ddae78e7b62c11165f', 5766251],
  ['986f3f685a6b68a2c570a28e806f13fa455a5c7e4bac4357a86815f344677b00', 5782223],
  ['1ba4881f8a97d92ff3480040db33c17e95626a2a6bd0407f45544f2138415372', 5824956],
  ['ca7d4a01760c9ad6c7ac148d7a41aea8837690520745d2d18d9c3f682f123ae9', 5834384],
  ['b114de0b05d8fab13988ea7945b5eabc2ad28649caa51b25aa3eccaa8b93ba91', 5834970],
  ['6794fc88b17f2d69cb185285d0f8ca720d2cb3611c3eb61dec5c8f7b015fc39f', 5834870],
  ['7714630c5f955fa45b69ae7083cd7c491965079825512f638bde64c4d63ef99a', 5835342],
  ['579fcb6a01340b5380294fea47b56d5af334c74d12964069bfd3c2142c5fbe96', 5835848],
  ['0900bd0e2e72b0f3f13be70930635aa2736d3ed9f64f288c9126fdeeceed2763', 5836221],
  ['701c90568985290a94b3cec388fcaeb66ab063478dbe3120b64aff754c936329', 5837263],
  ['96541b05e2ad3b67a74a7e4745fb2fc82d090e208fe2168d0f3a180d3a8f6a47', 5837756],
  ['6bf2d1d3f3d06f637b5b805a4302587cd1a3449348818fa8aa98681f38fbe041', 5837292],
  ['dde26b5f8a78d65b7e0b2ea4edba1bc2bed7ef35934085d75e07e62b0130951b', 5837985],
  ['ec22f91cbba85411e8f543692bf8f446450f80200cb439fd06f952cd308cf4ff', 5837993],
  ['b96813b1821f205a12884fcd588ef84ae02fd569af69ab7856516a44f70a556d', 5837981],
  ['a0129b02181ddcc16d991492dd295197d2128700ef13e3ff2f36ea5823183515', 5838104],
  ['357fc71c517b684cce180b19d4a936a2cd63cbc49bbc6fa993a302e4f082f283', 5838167],
  ['7f13fc8f5b8dad20d3626d19a04284fe8a91ecf93a923bf8f081866ba98c94bd', 5838316],
  ['88d95eb1220bc15a253a76c047274845ad80e0759b0bdebaa275d40a4c14863e', 5838337],
  ['224b7360d8a044c79d112a4c70ff5025cdceccbc6c06fb407c7cbf0d5bb37bd0', 5838483],
  ['0af6b354d5261cac44cd42fefb5fe5940a873427e3ee6255d33c274f39623ab5', 5840606],
  ['d1567cfa87b5986224f3c59ca4f1e5fb3f2b391a65c234ca4fbe0f18bd1700a6', 5840680],
  ['e22857404a44c4809787ef6bc39a8995970daa7d01f56fc6b1f9661c46c32350', 5841407],
  ['02d067963bcfc21279e425fd5f2f72e50928d688b95c7da1059a6aec34b61285', 5841826],
  ['0653dfe5b1601afe55796225b8aeb10b8c398de83697b11354b4211008e2d610', 5842155],
  ['b8e8b3c4fdc80b5b161fa20c992cf53abb7c25b2eb41d51d331d4c5cf992e6c2', 5843335],
  ['af533c6d1736106130ce75c87cfe63d440f6c82812c687a58c934b0bd9d5b82f', 5844044],
  ['e75624af03079dcbb4dd9563189526e0db455733ff3fb593972a8e1356fda311', 5844440],
  ['53274bbe5d87e6956b1ad5d60cf6def9944ba1742f4ff54b140453d10b42dc3c', 5844705],
  ['743711d2f601974b3b88f72aca553e9f8976addeaee95148855ab2d1c4b5fae0', 5846327],
  ['362366f16c7c719895f2064a7f912dbac7b9bfa62a3f21f6f954bef19a800e9a', 5846705],
  ['5945eba88a822b70aa6299c4712af7ad908f4a269953c09e01fa6840f0e88525', 5847424],
  ['7fbf95ecbb8ab5e1143c60bcedadf9452d7429e63cf84478d7ae9a244ffdeec2', 5847572],
  ['bfddcd30f1c66731f456540649231a3804c28f8a95dd8ad8cc2a6452618a5f69', 5848387],
  ['1cc8673115c6c85efb8918702d31396e81de0a0e923bc6b55c10bd5aa1e0fe9c', 5848821],
  ['4cbe25dfc2902eb9b2aaee84a94b80774b41cc48344462b66614575609bda707', 5879014],
  ['2d546a5f4b721f8b776fb86fe97ee6771d0b8f12fae467ac875a740ab3779d65', 5879502],
  ['56275cbcb746b840b6d731dd809c42a9efb320744da0efe8da3dabbe4cebb356', 5879502],
  ['c8bd1cbddaeed67aca9341981e777ddebc5a9a939f5eb4e682a204095bd9a692', 5882809],
  ['ddbf6e1c10d35ee684fd8f6829fa25c75e3d58c36d4d8d5ff9eb6ce3ed03020f', 5883071],
  ['d4605267b28f0980fe607768039f179a6882fd54b4b7223bff6ac4f962fe0ee8', 5883343],
  ['70da194fd9a9190293ffc75a3febf4b19f501496648b8e3d4ac923a7db1bf9f2', 5886891],
  ['c07e0ae5aa5495137fbdac0c36ee3e9b18dc3a974ca947889687b6b266debea3', 5888294],
  ['08c6adae7c9582f084e286d1131e28aaeda5b044e2553a2e9b96c000fda50c94', 5898605],
  ['072a98520a3b9b80db00001af26f49c6c672b8d186dc191d8b063aacb7355842', 5901419],
  ['49d872a74598592c297ee920c8b5fc35226ed0ca9d62ebe425d01ca969dbcefc', 5903520],
  ['08cddd3bb8af0bc31dadd984f5cad503adf10ab0eabb6dbbc72b6d1e83d0fd82', 5903655],
  ['1a1b242f4c0b759cdbc17561fad9d7513beff89bbbe76a40320878640a59e07c', 5903654],
  ['15c7139ad454891166d22eb8e5eb530357ed26772e44e3cea4a4744d49889ca0', 5904253],
  ['cdccbd0b2714858d07a12284215f9c7980742b086682e649ec6e466208600fbd', 5904976],
  ['4982f7d5e9ca440be8c45358f4c8a4b9f899fded902cb29db9ae842e17dff619', 5905111],
  ['05f5c37e4c864aaa0ce89ca6468e616531497b7d2a726ae51ecbc4af71c59d7b', 5905467],
  ['c0de75fdef929fc766519ae733be0bcdf6ab347982c8224a69f392bf9086a5e1', 5913091],
  ['33941f6832c2b02ea1899b56db2e06724704ce4ca483f74ecc21c35a1422cd16', 5911542],
  ['5e31e9ae09aba059e41c4f50da327086f8eb1f3220f52d6bba25798387e935bb', 5911524],
  ['7791a1fdb1c68b36bb48481c631b9dc2ac492ab6fb4bf0667287bc72875a8a39', 5911262],
  ['1be41a8a322d0497628ab090f2d0c1f21b825fe455d0907aebe476e9c654448c', 5911175],
  ['d427f6a565e93e69e380d082fde2ebf3c363d25f5fa11815723d5ddfeadc75b4', 5906166],
  ['f91871f0166ce5b84bfef52c2ac6aab07f7d99ea4cf340be1cbb7580043e5a25', 5906166],
  ['102c7310e3f0d7f9074c7f8d698206ac88612054b894d97b70de495b9b3c98e2', 5906210],
  ['1ff4a54cca198f06591385b633ea47f462421111da404fc86c8fafec0d052b4f', 5906123],
  ['4e93579083b1c466f51b805c792a35db29673e56c11c7e86697136deccf3f81c', 5905930],
  ['0d62272504c1846277dfec29a976d391538da8193019c7a30223a80e54dfd0f6', 5905750],
  ['dd06164440b77beb47b08473274fbad962998493f8c78a67b877e09626925d5d', 5914292],
  ['eda3516bb7895cd7709ffc1da1a306e4bd6ace27b44dc99aa3e857247314a8fa', 5944117],
  ['7cdfb2c64130b4e34c14f9f7a758d7a0ed7d2e859747a884340c09718c8f3bdb', 5957604],
  ['d1931741833889353b6446ec353a94ecc259e068303b8a00569bdbc092c00b72', 6015417],
  ['648c297f67fd6c6d830d52fe82030ef404c72833e343914bd636422c7d6c873c', 6017900],
  ['f9b921aa0e80a81807893a4729470eb89657d40d219c22f85113ecbc7219b9b4', 6018251],
  ['a3bf0486b2cc476a58b02ea05821134ff0b23af270a4782d2bc67c139e9e6155', 6040267],
  ['4ba3ababb1ec20bc33adf293df577630a24c3ea888bf7434e4e7900cd0eabeee', 6048015],
  ['d186ff931a1949f59079fbaee9f1e0e3390500fcaa41e9936ff8fab1deabea41', 6050944],
  ['a00110c69830c64769d071dc2e62e870d2d61fdc7074320e71ca62a7a68aa2c5', 6085056],
  ['075eb443dff2770c2d8b1032d7c1c38ab0aeb56fcd45fa6546041365be7bf4c6', 6094362],
  ['4e757f51142de3e8a7bcf6b94c9e6e42490ffdab2f98495f13c1da4c6c4cc2dc', 6108787],
  ['be9037055846f315bf64a99954b3ef82da8f1454563251af056df654c8468e16', 6109178],
  ['2c309e169d6806f4fdca60cc3911339348b889c6ea416dfcb0a0a95c2a5fa16b', 6118901],
  ['9535e05ec9162766a7324e16d26ea00f692efabc0d838efb071e353d3e4487a1', 6130496],
  ['63f128d09397a0bf48634a7deb4513d87c21c21ab4ac093a1a8696ca61a6d951', 6137021],
  ['699dc009eb2d76d34845abbb3735c01f574c1ac499f1f57c7a12cd50914c1fe5', 6137045],
  ['386a1a18139b734e361a0ed57c14d59b880f8daf070bc05b464417c965e5308e', 6137776],
  ['49ff3df1dd3baf323becc380dd9ecaa5595db56c4fab3bfd253ca40e0b4187e9', 6142079],
  ['4a296892c34a9029f85ea7f7c94515518968fbc29538ee34fdbe67ac34e0d0dc', 6175006],
  ['d3575ab4207e499246951d3fdd083d289d44c709c69c861712b03aa59e8dd26e', 6193940],
  ['9954754a56695ecf951cc70057986a5a243d29dec4eafa3165611a14f013e9e0', 6214260],
  ['486a363ddfbfe4b8abe827c70db00990d7ba982cff898c933beae2a7f6b5fff1', 6220338],
  ['342ea03ab07e3c9e5bf66f440c4bbc83d8e41a387fd38a25a3b1e6c78cfa648f', 6235173],
  ['b5862716d1fddce9e9c613081efd36a0278941c5971a172cb63fae6fae4e6055', 6239236],
  ['3194e6ab5beb32c1a8f96001cf1068ad1c2a14c233635ec9ca77d5a2fbc8b5c4', 6240853],
  ['60299c0f9486ff9c04d3f3f5c635aa5da6d341382ee6dfb6d18125abf06bf266', 6243334],
]);
const allowedLengths = new Set(artifacts.values());
const qualifiedBackendModules = new WeakMap();
const compileWasm = WebAssembly.compile.bind(WebAssembly);
const Module = WebAssembly.Module;
const byteLength = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  'byteLength',
).get;
const compilations = new Map();
export function hwp5VerticalMarginsArtifactQualified(sha256) {
  return artifacts.has(sha256);
}
export function hwp5VerticalMarginsBackendQualified(module) {
  return qualifiedBackendModules.has(module);
}
async function verifiedArtifact(input) {
  if (!(input instanceof Uint8Array) || !allowedLengths.has(byteLength.call(input)))
    throw Error('InvalidHwp5VerticalMarginsArtifact');
  const owned = new Uint8Array(input);
  if (!globalThis.crypto?.subtle) throw Error('Hwp5VerticalMarginsDigestUnavailable');
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', owned));
  const sha256 = Array.from(digest, (value) => value.toString(16).padStart(2, '0')).join('');
  if (artifacts.get(sha256) !== owned.length) throw Error('UnqualifiedHwp5VerticalMarginsArtifact');
  return { owned, sha256 };
}
/** Returned bytes are owned; callers cannot mutate any previously issued module proof. */
export async function verifiedHwp5VerticalMarginsBytes(input) {
  return (await verifiedArtifact(input)).owned;
}
export async function compileHwp5VerticalMarginsModule(input) {
  const { owned, sha256 } = await verifiedArtifact(input);
  const previous = compilations.get(sha256);
  if (previous) return previous;
  const pending = compileWasm(owned).then((module) => {
    if (!(module instanceof Module)) throw Error('InvalidHwp5VerticalMarginsModule');
    qualifiedBackendModules.set(module, owned);
    return module;
  });
  compilations.set(sha256, pending);
  void pending.catch(() => {
    if (compilations.get(sha256) === pending) compilations.delete(sha256);
  });
  return pending;
}
/** Structured-clone loses the proof. Worker receives owned bytes and re-verifies/recompiles,
 * never a caller-supplied hash, enabled flag, or a purported Module-to-bytes association. */
export function copyHwp5VerticalMarginsModuleBytes(module) {
  const bytes = qualifiedBackendModules.get(module);
  return bytes ? new Uint8Array(bytes) : undefined;
}
