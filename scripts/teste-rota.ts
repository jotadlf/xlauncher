// Teste da navegação (0.2.3): a rota vai sendo consumida e detecta quando sai do caminho.
import { makeLine, offLimit, snap, split } from '../src/modules/maps/progress';
const ok = (n: string, c: boolean) => console.log(`${n}: ${c ? 'ok' : 'FALHOU'}`);
// Rota em L de ~2,2 km: sobe 1,1 km e vira para leste
const l = makeLine([-49, -16, -49, -15.99, -48.99, -15.99]);
const a = snap(l, -15.995, -49.0002)!;
ok('r1. no meio da primeira reta: metade feita', Math.abs(a.along - 556) < 20 && a.off < 30);
const b = snap(l, -15.99, -48.995, a.seg)!;
const [feito, falta] = split(l, b);
ok('r2. depois da curva: o trecho feito inclui a curva', b.seg === 1 && feito.length === 3 && falta.length === 2);
ok('r3. falta menos depois de andar', l.total - b.along < l.total - a.along);
const c = snap(l, -15.98, -49.005, b.seg)!;
ok('r4. 1 km fora da rota: saiu do caminho', c.off > offLimit('car', 10));
const d = snap(l, -15.9951, -49.0001, b.seg)!;
ok('r5. a 15 m da rota: não conta como fora', d.off < offLimit('foot', 10));
