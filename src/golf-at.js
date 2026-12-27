// The featured parks with a golf course beside the trails (data/golf/<id>.json, baked by scripts/bake-golf.mjs). Small, so that the ones without
// never load src/golf.js.
const COURSES = new Set('angelfire bend bpw crestedbutte fortwilliam keystone killington lenzerheide les2alpes mammoth morzine northshore northstar parkcity queenstown rotorua snowshoe steamboat sunpeaks sunvalley thredbo whistler winterberg'.split(' '));
export const golfAt = (id) => COURSES.has(id);
