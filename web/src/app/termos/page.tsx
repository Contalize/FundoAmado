import type { Metadata } from "next";
import Link from "next/link";
import { PaginaLegal } from "@/components/legal/PaginaLegal";
import { CONTROLADOR, EMAIL_PRIVACIDADE } from "@/lib/termos";

export const metadata: Metadata = { title: "Termos de Uso" };

// Mudou algo relevante aqui → subir TERMOS_VERSAO (src/lib/termos.ts), o que pede novo aceite a todos.
export default function TermosPage() {
  return (
    <PaginaLegal titulo="Termos de Uso">
      <p>
        Estes termos valem entre você e {CONTROLADOR}, responsável pelo FundoAmado. Ao criar a conta, você concorda com
        eles e com a <Link href="/privacidade">Política de Privacidade</Link>, que faz parte destes termos.
      </p>

      <h2>1. O que é o FundoAmado</h2>
      <p>
        Um app para organizar as finanças e os projetos de uma família ou grupo: lançamentos, planejamento, projetos,
        tarefas e listas de compras. Não é banco nem instituição de pagamento, não movimenta dinheiro, não acessa suas
        contas bancárias e não dá consultoria financeira, contábil ou jurídica. Os números são calculados a partir do
        que vocês registram.
      </p>

      <h2>2. Sua conta</h2>
      <ul>
        <li>É para pessoas com 18 anos ou mais.</li>
        <li>Use dados verdadeiros. A conta é pessoal: não compartilhe sua senha.</li>
        <li>Se suspeitar de acesso indevido, troque a senha em Conta e nos avise.</li>
      </ul>

      <h2>3. Família e convites</h2>
      <p>
        Quem você convida passa a ver o que é compartilhado da família. O que você marcar como &quot;Só eu&quot; fica só
        com você. Convide apenas quem deve ver esses dados.
      </p>

      <h2>4. O que você registra</h2>
      <p>
        Você é responsável pelo que registrar, inclusive dados de outras pessoas, como fornecedores e convidados.
        Registre dados de terceiros só quando tiver um motivo legítimo. O app não entra em contato com terceiros.
      </p>

      <h2>5. Uso não permitido</h2>
      <ul>
        <li>usar o app para atividade ilegal;</li>
        <li>tentar acessar dados de outras famílias ou burlar a segurança;</li>
        <li>sobrecarregar o serviço de propósito.</li>
      </ul>

      <h2>6. Funcionamento</h2>
      <p>
        O app está em fase de testes: pode mudar, ficar fora do ar por um tempo ou ter erros. Fazemos o possível para que
        funcione bem e os cálculos estejam certos, mas confira o que for importante e guarde uma cópia dos seus dados
        (Conta → Histórico → Exportar).
      </p>

      <h2>7. Preço</h2>
      <p>Hoje o uso é gratuito. Se isso mudar, avisaremos antes, e você decide se continua.</p>

      <h2>8. Encerramento</h2>
      <p>
        Você pode parar de usar e pedir a exclusão da conta a qualquer momento (Política de Privacidade, item 7). Uma
        conta que desrespeite estes termos pode ser suspensa.
      </p>

      <h2>9. Mudanças nestes termos</h2>
      <p>Uma mudança relevante vira nova versão: o app avisa e pede um novo aceite antes de você continuar.</p>

      <h2>10. Lei e foro</h2>
      <p>
        Valem as leis do Brasil, inclusive o Código de Defesa do Consumidor. Fica eleito o foro do seu domicílio.
        Dúvidas: {EMAIL_PRIVACIDADE}.
      </p>
    </PaginaLegal>
  );
}
