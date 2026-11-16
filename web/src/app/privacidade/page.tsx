import type { Metadata } from "next";
import { PaginaLegal } from "@/components/legal/PaginaLegal";
import { CONTROLADOR, EMAIL_PRIVACIDADE } from "@/lib/termos";

export const metadata: Metadata = { title: "Política de Privacidade" };

// Texto em linguagem simples (LGPD art. 6º, VI e art. 9º). Descreve o app como ele é: mudou o que o app coleta ou
// com quem compartilha → atualizar aqui e subir TERMOS_VERSAO (src/lib/termos.ts), o que pede novo aceite.
export default function PrivacidadePage() {
  return (
    <PaginaLegal titulo="Política de Privacidade">
      <div className="legal-resumo">
        <p>
          <strong>Em resumo:</strong>
        </p>
        <ul>
          <li>Usamos seus dados só para o app funcionar para você e para a sua família.</li>
          <li>Não vendemos dados, não usamos para publicidade e não há rastreadores de terceiros.</li>
          <li>Os dados ficam em servidores do Supabase e da Vercel, nos Estados Unidos.</li>
          <li>Você pode pedir cópia, correção ou exclusão a qualquer momento.</li>
        </ul>
      </div>

      <h2>1. Quem é responsável</h2>
      <p>
        O controlador dos dados é {CONTROLADOR}. Para qualquer assunto de privacidade, inclusive os pedidos do item 7,
        escreva para {EMAIL_PRIVACIDADE}.
      </p>

      <h2>2. Quais dados tratamos</h2>
      <ul>
        <li>
          <strong>Conta:</strong> nome, e-mail e senha. A senha passa pelo nosso servidor só para ser enviada ao
          serviço de login (Supabase Auth), que a guarda cifrada; o FundoAmado não a armazena nem a registra.
        </li>
        <li>
          <strong>Aceite:</strong> a versão destes documentos e a data e hora em que você os aceitou.
        </li>
        <li>
          <strong>O que você registra:</strong> lançamentos (valores, datas, descrições, categorias, formas de
          pagamento, contas), planejamento (orçamentos, fixos, provisões, metas), projetos, tarefas, listas de compras e
          os comprovantes que você enviar. Se você usar os módulos opcionais: catálogo de produtos e despensa, itens e
          notas fiscais da casa, tarefas domésticas, agenda e ideias de passeio do casal, ficha e cuidados dos pets e a
          lista de convidados do casamento (nome de cada grupo, quantas pessoas e observações de alimentação).
        </li>
        <li>
          <strong>Histórico de alterações:</strong> quem criou, alterou ou excluiu cada registro, e quando, para que a
          família possa conferir. A ficha e os cuidados dos pets não entram nesse histórico.
        </li>
        <li>
          <strong>Dados técnicos:</strong> cookies estritamente necessários para manter você conectado e pequenas
          preferências guardadas só no seu aparelho (como a última forma de pagamento usada). Os provedores registram
          dados de acesso (endereço IP, data e hora) para segurança e funcionamento.
        </li>
      </ul>
      <p>
        Não pedimos CPF, endereço, telefone nem dados bancários (senha de banco, número de cartão). O app não acessa sua
        conta no banco: um extrato só entra se você importar o arquivo, que é lido no seu próprio aparelho; só as linhas
        que você confirmar viram lançamentos.
      </p>

      <h2>3. Para que usamos e com qual base legal</h2>
      <ul>
        <li>
          <strong>Prestar o serviço que você pediu</strong> (criar a conta, guardar e mostrar seus registros,
          compartilhar com a sua família): execução de contrato (LGPD, art. 7º, V).
        </li>
        <li>
          <strong>Segurança e prevenção de acesso indevido:</strong> legítimo interesse (art. 7º, IX), só no
          necessário.
        </li>
        <li>
          <strong>Cumprir obrigações legais</strong>, quando houver (art. 7º, II).
        </li>
      </ul>
      <p>
        As sugestões do app (categoria de um gasto, contas que se repetem) são feitas só a partir dos seus próprios
        registros e para você. Não usamos seus dados para publicidade, para treinar inteligência artificial nem para
        decisões automatizadas sobre você.
      </p>

      <h2>4. Quem vê seus dados</h2>
      <ul>
        <li>
          <strong>A sua família no app:</strong> as pessoas da mesma família veem o que é compartilhado; o que você
          marcar como &quot;Só eu&quot; fica visível só para você. Quem entra com um código de convite passa a ver o que
          é compartilhado.
        </li>
        <li>
          <strong>Os provedores que operam o app</strong> (operadores, art. 39): Supabase (banco de dados, login,
          arquivos e e-mails da conta) e Vercel (hospedagem do site). Eles tratam os dados só para prestar esse serviço.
        </li>
        <li>
          <strong>Open Food Facts</strong> (base aberta de produtos, com sede na França): quando você lê ou digita um
          código de barras que a sua família ainda não cadastrou, o app consulta esse número lá para sugerir o nome do
          produto. Vai só o número do código de barras, enviado pelo nosso servidor, sem nada que identifique você, a
          sua família ou o seu aparelho.
        </li>
        <li>
          <strong>Autoridades</strong>, quando houver ordem judicial ou obrigação legal.
        </li>
      </ul>
      <p>Não vendemos nem compartilhamos seus dados com mais ninguém.</p>

      <h2>5. Onde os dados ficam</h2>
      <p>
        Os servidores do Supabase e da Vercel ficam nos Estados Unidos. Essa transferência internacional segue o art. 33
        da LGPD, com base nas cláusulas contratuais de proteção de dados desses provedores. A comunicação entre o seu
        aparelho e o app é cifrada (HTTPS), e o banco só entrega a cada pessoa os dados da própria família.
      </p>

      <h2>6. Por quanto tempo guardamos</h2>
      <p>
        Enquanto a sua conta existir. Se você pedir a exclusão, apagamos em até 30 dias a sua conta e o que é só seu
        (&quot;Só eu&quot;), inclusive no histórico de alterações. O que é compartilhado continua com as outras pessoas
        da família, que também usam esses registros. Cópias de segurança dos provedores são substituídas no ciclo
        normal deles. Guardamos por mais tempo só o que a lei exigir.
      </p>

      <h2>7. Seus direitos</h2>
      <p>Pela LGPD (art. 18), você pode a qualquer momento:</p>
      <ul>
        <li>confirmar se tratamos seus dados e acessá-los;</li>
        <li>corrigir dados incompletos, inexatos ou desatualizados;</li>
        <li>pedir anonimização, bloqueio ou eliminação do que for desnecessário ou excessivo;</li>
        <li>pedir a portabilidade dos seus dados;</li>
        <li>saber com quem compartilhamos;</li>
        <li>pedir a exclusão da conta;</li>
        <li>reclamar à ANPD (Autoridade Nacional de Proteção de Dados).</li>
      </ul>
      <p>
        No próprio app, você corrige seu nome em Conta e baixa uma cópia do histórico completo (planilha CSV) em Conta
        → Histórico. Para os demais pedidos, inclusive excluir a conta, escreva para {EMAIL_PRIVACIDADE}: respondemos
        em até 15 dias.
      </p>

      <h2>8. Segurança</h2>
      <p>
        Conexão cifrada, senha guardada só pelo serviço de login, cada família isolada no banco por regras de acesso,
        comprovantes em área privada e histórico de alterações. Nenhum sistema é infalível: se houver um incidente que
        possa trazer risco ou dano relevante, avisaremos você e a ANPD (art. 48).
      </p>

      <h2>9. Crianças e adolescentes</h2>
      <p>O FundoAmado é para pessoas com 18 anos ou mais. Não crie conta para menores de idade.</p>

      <h2>10. Mudanças nesta política</h2>
      <p>Uma mudança relevante vira nova versão: o app avisa e pede um novo aceite antes de você continuar.</p>
    </PaginaLegal>
  );
}
