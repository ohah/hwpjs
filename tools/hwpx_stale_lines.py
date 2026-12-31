"""Expected loss of stored line layout around changed HWPX paragraphs.

An engine may keep the lines of a paragraph only while the paragraph reads the same.
In a list (a cell, a text box, a note) the paragraphs behind it move as well, and so do
the lines that hold the table or the drawing around it.
"""
P = '{http://www.hancom.co.kr/hwpml/2011/paragraph}'


def drop_stale_lines(root, changed):
    parents = {child: node for node in root.iter() for child in node}

    def clear(paragraph):
        for lines in paragraph.findall(P + 'linesegarray'):
            paragraph.remove(lines)

    for paragraph in changed:
        node = paragraph
        while node is not None:
            clear(node)
            holder = parents.get(node)
            if holder is None or holder is root:
                break
            siblings = list(holder)
            for sibling in siblings[siblings.index(node) + 1:]:
                if sibling.tag == P + 'p':
                    clear(sibling)
            node = holder
            while node is not None and node.tag != P + 'p':
                node = parents.get(node)


def drop_stale_lines_at(root, nodes):
    """Find the paragraph of each edited leaf in the independent expected tree."""
    parents = {child: node for node in root.iter() for child in node}
    changed = set()
    for node in nodes:
        while node.tag != P + 'p':
            if node not in parents:
                raise ValueError("Missing edited paragraph")
            node = parents[node]
        changed.add(node)
    drop_stale_lines(root, changed)
