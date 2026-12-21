// Editing example only. No checker outcome is attached to this document.
export const example = `fn keep(x: u8) -> u8
    ensures { result ≡ x }
{
    x
}

fn example() -> u8 {
    keep(7)
}
`;
export const callOffset = example.lastIndexOf("keep(");
