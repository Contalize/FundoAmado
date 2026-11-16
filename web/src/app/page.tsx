import type { Metadata } from "next";
import Link from "next/link";
import { CalendarCheck, CreditCard, Hammer, ReceiptText, Scale, ShoppingCart } from "lucide-react";
import { Logo } from "@/components/Logo";

export const metadata: Metadata = {
  title: { absolute: "FundoAmado · O dinheiro de vocês, em um lugar só" },
};

// Página pública da raiz: o que o app faz, como começar e as dúvidas comuns. Quem já entrou nem a vê (o proxy manda
// para o Início). Só descreve o que já está no ar; as respostas sobre dados e preço repetem a Política e os Termos,
// então mudou lá, muda aqui.
const FUNCOES = [
  {
    Icone: ReceiptText,
    titulo: "Lançamentos",
    texto: "Gastos e receitas em poucos toques, com comprovante. Ou importe o extrato do banco em OFX ou CSV.",
  },
  {
    Icone: Scale,
    titulo: "Divisão da casa",
    texto: "Quem pagou o quê e a parte de cada um no mês. O que for marcado como “Só eu” fica só com quem lançou.",
  },
  {
    Icone: CalendarCheck,
    titulo: "Planejar",
    texto: "Orçamento do mês, provisões e metas. As contas fixas entram sozinhas todo mês.",
  },
  {
    Icone: CreditCard,
    titulo: "Cartões e faturas",
    texto: "Cada cartão com o dia em que fecha e vence, e a fatura do mês à vista. O cheque especial também.",
  },
  {
    Icone: ShoppingCart,
    titulo: "Mercado",
    texto: "Lista de compras compartilhada: montem juntos e risquem no mercado. Bipe o código de barras e veja o preço das últimas compras.",
  },
  {
    Icone: Hammer,
    titulo: "Projetos",
    texto: "Reforma, imóvel, viagem: etapas, cotações e quanto já foi gasto em cada uma.",
  },
];

const PASSOS = [
  { titulo: "Crie sua conta", texto: "Nome, e-mail e senha. Depois, confirme pelo link que chega no seu e-mail." },
  {
    titulo: "Monte a família",
    texto:
      "Quem chega primeiro escolhe “Criar família” e convida os outros. Quem recebeu um convite escolhe “Tenho um convite” e digita o código.",
  },
  { titulo: "Faça o primeiro lançamento", texto: "Toque em “Lançar”, em qualquer tela, e registre um gasto ou uma receita." },
];

const PERGUNTAS = [
  {
    pergunta: "Meus dados estão seguros?",
    resposta: (
      <>
        A conexão é cifrada (HTTPS), a senha fica só com o serviço de login, que a guarda cifrada, e cada família só
        enxerga os próprios dados. Não vendemos dados, não usamos para publicidade e não há rastreadores de terceiros.
        Os detalhes estão na <Link href="/privacidade">Política de Privacidade</Link>.
      </>
    ),
  },
  {
    pergunta: "Preciso ligar o app à minha conta do banco?",
    resposta:
      "Não. O FundoAmado não é banco, não movimenta dinheiro e não acessa conta bancária. Ele não pede senha de banco nem número de cartão. Você lança à mão ou importa o arquivo do extrato, que é lido no seu próprio aparelho.",
  },
  {
    pergunta: "Os outros veem tudo o que eu lanço?",
    resposta: "Veem o que é da família. O que você marcar como “Só eu” fica só com você.",
  },
  {
    pergunta: "Quanto custa?",
    resposta: "Hoje o uso é gratuito. Se isso mudar, avisamos antes, e você decide se continua.",
  },
  {
    pergunta: "Funciona no celular?",
    resposta:
      "Sim, no navegador do celular ou do computador. No celular, adicione à tela de início pelo menu do navegador e ele abre como um app.",
  },
  {
    pergunta: "O app já está pronto?",
    resposta:
      "Está em fase de testes: pode mudar e ter erros. Você pode baixar uma cópia dos seus dados quando quiser, em Conta → Histórico → Exportar.",
  },
];

export default function Apresentacao() {
  return (
    <div className="vitrine">
      <header className="vitrine-topo">
        <Logo className="logo-img--header" />
        <Link href="/login" className="vitrine-entrar">
          Entrar
        </Link>
      </header>

      <main>
        <section className="vitrine-hero">
          <p className="vitrine-kicker">Para quem mora sozinho, a dois ou em família</p>
          <h1>O dinheiro de vocês, em um lugar só.</h1>
          <p className="vitrine-lead">
            Cada pessoa lança o que pagou, e o FundoAmado mostra quanto sobra no mês, quem pagou o quê e a parte de cada
            um. Sem planilha e sem conta de cabeça.
          </p>
          <div className="vitrine-acoes">
            <Link href="/cadastro" className="btn-submit">
              Criar conta
            </Link>
            <Link href="/login" className="vitrine-link">
              Já tenho conta
            </Link>
          </div>
        </section>

        <section className="vitrine-secao" aria-labelledby="o-que-faz">
          <h2 id="o-que-faz">O que ele faz</h2>
          <ul className="vitrine-grade">
            {FUNCOES.map(({ Icone, titulo, texto }) => (
              <li key={titulo} className="card vitrine-item">
                <span className="vitrine-icone" aria-hidden>
                  <Icone size={22} />
                </span>
                <h3>{titulo}</h3>
                <p>{texto}</p>
              </li>
            ))}
          </ul>
          <p className="vitrine-nota">
            E mais: tarefas, os pets, a casa (enxoval e garantias) e a agenda do casal. Cada pessoa escolhe o que aparece
            no menu dela.
          </p>
        </section>

        <section className="vitrine-secao" aria-labelledby="como-comecar">
          <h2 id="como-comecar">Como começar</h2>
          <ol className="vitrine-grade vitrine-passos">
            {PASSOS.map(({ titulo, texto }) => (
              <li key={titulo} className="card vitrine-item">
                <h3>{titulo}</h3>
                <p>{texto}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="vitrine-secao" aria-labelledby="perguntas">
          <h2 id="perguntas">Perguntas frequentes</h2>
          <div className="card vitrine-perguntas">
            {PERGUNTAS.map(({ pergunta, resposta }) => (
              <details key={pergunta}>
                <summary>{pergunta}</summary>
                <p>{resposta}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="card vitrine-final" aria-labelledby="comece">
          <h2 id="comece">Comece pela sua conta</h2>
          <p>Depois, é só convidar quem divide as contas com você.</p>
          <Link href="/cadastro" className="btn-submit">
            Criar conta
          </Link>
        </section>
      </main>

      <footer className="vitrine-rodape">
        <Link href="/termos">Termos de Uso</Link>
        <Link href="/privacidade">Política de Privacidade</Link>
      </footer>
    </div>
  );
}
