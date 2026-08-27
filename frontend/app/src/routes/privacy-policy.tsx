import { createFileRoute, Link } from '@tanstack/react-router';

export const Route = createFileRoute('/privacy-policy')({
  head: () => ({
    meta: [
      {
        title: 'Política de Privacidade | Guará',
      },
    ],
  }),
  component: PrivacyPolicyPage,
  ssr: true,
});

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-8">
      <h2 className="text-base font-black text-text sm:text-lg">{title}</h2>
      <div className="mt-2 space-y-3 text-[14px] leading-relaxed text-text-sub">
        {children}
      </div>
    </section>
  );
}

function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-bg px-4 py-10 sm:py-16">
      <div className="mx-auto w-full max-w-2xl">
        <Link to="/" className="inline-block">
          <img
            src="/icons/icon-text.png"
            alt="Ícone da Guará"
            className="h-9"
          />
        </Link>

        <h1 className="mt-6 text-2xl font-black tracking-tight text-text sm:text-3xl">
          Política de Privacidade
        </h1>
        <p className="mt-2 text-[13px] text-text-muted">
          Última atualização: 24 de agosto de 2026
        </p>

        <p className="mt-6 text-[14px] leading-relaxed text-text-sub">
          Esta Política de Privacidade descreve como a Guará ("nós",
          "plataforma") coleta, usa, armazena e compartilha dados pessoais dos
          usuários que se cadastram na plataforma, das imobiliárias que a
          utilizam e dos leads gerados por essas imobiliárias, em conformidade
          com a Lei Geral de Proteção de Dados (Lei nº 13.709/2018 — LGPD). Ao
          usar a Guará, você concorda com as práticas descritas aqui.
        </p>

        <Section title="1. Dados coletados por formulários">
          <p>
            Coletamos dados fornecidos diretamente em formulários dentro da
            plataforma, incluindo:
          </p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <strong className="text-text">
                Cadastro e conclusão de conta:
              </strong>{' '}
              nome completo e telefone, associados ao e-mail usado na
              autenticação.
            </li>
            <li>
              <strong className="text-text">
                Cadastro manual de leads no CRM:
              </strong>{' '}
              nome, telefone, e-mail e informações sobre o interesse imobiliário
              do lead (tipo de negócio, tipo de imóvel, localização, faixa de
              preço e demais preferências), inseridas pela imobiliária.
            </li>
            <li>
              <strong className="text-text">
                Formulários de captação de leads do Facebook/Instagram (Lead
                Ads):
              </strong>{' '}
              quando uma imobiliária conecta sua conta de anúncios e um usuário
              preenche um formulário de anúncio no Facebook ou Instagram,
              recebemos automaticamente da Meta os dados enviados nesse
              formulário — normalmente nome, telefone e e-mail — para criar o
              lead correspondente no CRM da imobiliária.
            </li>
          </ul>
        </Section>

        <Section title="2. Dados coletados da conta de anúncios Meta">
          <p>
            Quando uma imobiliária opta por conectar sua conta do Facebook para
            integrar anúncios (Meta Ads), coletamos e armazenamos, via API
            oficial da Meta (Graph API):
          </p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              Identificador e nome do perfil do Facebook que autorizou a
              conexão.
            </li>
            <li>
              Páginas do Facebook vinculadas à conta e suas respectivas contas
              de anúncios (nome e identificador).
            </li>
            <li>
              Métricas e dados de desempenho de campanhas publicitárias
              (investimento, alcance, cliques, conversões e indicadores
              semelhantes), usados para exibir relatórios de marketing dentro da
              plataforma.
            </li>
            <li>
              Dados de leads gerados por formulários de anúncios (Lead Ads)
              vinculados às páginas conectadas, conforme descrito na seção
              anterior.
            </li>
          </ul>
          <p>
            Não temos acesso à senha da conta do Facebook do usuário — a
            autorização é feita via login oficial da Meta (OAuth), e o usuário
            pode revogar o acesso a qualquer momento pela própria plataforma ou
            diretamente nas configurações de aplicativos da sua conta Meta.
          </p>
        </Section>

        <Section title="3. Como usamos os dados">
          <ul className="list-disc space-y-1.5 pl-5">
            <li>Criar e manter a conta do usuário na plataforma.</li>
            <li>
              Permitir que imobiliárias gerenciem seus próprios leads, funil de
              vendas e integrações de marketing.
            </li>
            <li>
              Exibir relatórios e indicadores de desempenho de campanhas de
              anúncios conectadas.
            </li>
            <li>Comunicação sobre a conta, suporte e avisos operacionais.</li>
            <li>
              Segurança, prevenção a fraude e cumprimento de obrigações legais.
            </li>
          </ul>
        </Section>

        <Section title="4. Compartilhamento de dados">
          <p>Não vendemos dados pessoais. Compartilhamos dados apenas com:</p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              A imobiliária responsável pelo lead, para o atendimento comercial
              dentro do CRM.
            </li>
            <li>
              Provedores de infraestrutura que processam dados em nosso nome
              (ex.: hospedagem e banco de dados na Google Cloud/Firebase), sob
              obrigações contratuais de confidencialidade.
            </li>
            <li>
              A Meta Platforms, exclusivamente para viabilizar a integração de
              anúncios autorizada pela própria imobiliária.
            </li>
            <li>Autoridades públicas, quando exigido por lei.</li>
          </ul>
        </Section>

        <Section title="5. Armazenamento e segurança">
          <p>
            Os dados são armazenados em infraestrutura Google Cloud/Firebase com
            controles de acesso restritos por permissão. Tokens de acesso a
            integrações (como o Facebook) são guardados em cofre de segredos
            dedicado, nunca em texto plano nas coleções de dados da aplicação.
          </p>
        </Section>

        <Section title="6. Direitos do titular dos dados">
          <p>
            Nos termos da LGPD, o titular dos dados pode solicitar, a qualquer
            momento: confirmação da existência de tratamento, acesso, correção,
            anonimização, portabilidade, eliminação dos dados e revogação do
            consentimento. Para exercer esses direitos, entre em contato pelo
            canal indicado na seção "Contato".
          </p>
        </Section>

        <Section title="7. Retenção dos dados">
          <p>
            Mantemos os dados pelo tempo necessário para cumprir as finalidades
            descritas nesta política, o vínculo contratual com a imobiliária e
            obrigações legais aplicáveis. Após esse período, os dados são
            eliminados ou anonimizados.
          </p>
        </Section>

        <Section title="8. Alterações desta política">
          <p>
            Esta política pode ser atualizada periodicamente. Alterações
            relevantes serão comunicadas dentro da plataforma ou por e-mail.
          </p>
        </Section>

        <Section title="9. Contato">
          <p>
            Dúvidas sobre esta política ou sobre o tratamento de dados pessoais
            podem ser enviadas para{' '}
            <a
              href="mailto:activeimobcontato@gmail.com"
              className="font-semibold text-orange hover:underline"
            >
              activeimobcontato@gmail.com
            </a>
            .
          </p>
        </Section>
      </div>
    </div>
  );
}
