// The featured parks with hay meadows beside the trails (data/hay/<id>.json, baked by scripts/bake-hay.mjs). Small, so that the ones without
// never load src/hay.js.
const HAY_AT = new Set('bentonville bpw chatel christchurch dyfi finale glentress hafjell kranjska laax lathuile lenzerheide leogang livigno morzine mountaincreek paganella pal saalbach salida schladming serfaus soelden stellenbosch tignes verbier winterberg'.split(' '));
export const hayAt = (id) => HAY_AT.has(id);
