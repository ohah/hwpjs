// Apply only to the original XML. The saved XML must match the entire expected tree,
// including the lines of unaffected paragraphs and their descendants.
export const expectedTextReflow = `
def reflow(root,changed):
 parents={child:owner for owner in root.iter() for child in owner}
 dirty=set()
 for item in changed:
  while item is not None and item not in dirty:
   dirty.add(item)
   item=parents.get(item)
 # A nested list reflows from the first changed or unmeasured paragraph onward.
 for owner in list(root.iter()):
  moved=False
  for para in owner.findall(p+'p'):
   caches=para.findall(p+'linesegarray')
   if para in dirty or not caches:
    moved=owner is not root
   if moved or para in dirty:
    for cache in caches: para.remove(cache)
`;
