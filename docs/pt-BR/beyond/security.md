# Segurança num sistema de verdade

::: tip Em resumo
O exemplo não tem login. Quem consegue abrir a aplicação web pode ler todos os pedidos, decidi-los e digitar qualquer nome
como analista de crédito. O banco de dados aceita todos que o alcançam. Para pessoas inventadas na sua própria máquina,
tudo bem. Esta página diz o que um setor de empréstimos de verdade precisaria, e em que ordem.
:::

## Uma assinatura que qualquer um pode escrever {#a-signature-anyone-can-write}

No banco de papel, a última folha de uma pasta leva uma assinatura. Ela vale alguma coisa porque o banco sabe quem pode
se sentar naquela mesa e confere o crachá na porta.

Este exemplo tem a folha e a linha da assinatura, mas não tem porta nem crachá. Se eu escrevo "Jane Smith" na linha, a
pasta diz que Jane Smith aprovou o empréstimo. A história está completa e com data, ninguém nunca a editou, e ela está
errada.

## O que está aberto hoje {#what-is-open-today}

| Quem | Pode fazer isto |
|---|---|
| Quem consegue abrir a aplicação web | Ler todos os pedidos, com os documentos de identidade |
| A mesma pessoa | Aprovar ou negar qualquer pedido em análise manual, com qualquer nome |
| A mesma pessoa | Enviar pedidos sem limite |
| Quem alcança o KurrentDB | Ler, acrescentar e apagar tudo |

O nome vem direto do navegador:

```csharp
public sealed record DecisionRequest(DecisionOutcome? Decision,
    string? Underwriter, string? Reason);
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/ApplicationEndpoints.cs)

O servidor verifica que o nome não está vazio e o grava no evento como `Responsible`. O `Program.cs` até chama
`UseAuthorization()`, mas nenhuma página, endpoint ou hub exige nada, então ele deixa todos passarem.

Duas coisas já estão bem feitas e vale mantê-las. A página põe todos os dados no navegador como texto puro, então um
motivo que contém HTML é mostrado e não executado. E as regras são verificadas no servidor, então mudar a página no seu
navegador não deixa você decidir um pedido que já foi decidido.

::: warning Se você o puser num servidor
Fique só com dados de exemplo, como diz o README. Um endereço público sem login é um endereço público, mesmo que ninguém
tenha sido avisado dele. [Faça o deploy num servidor](/pt-BR/run/kedgr) descreve essa montagem.
:::

## Primeiro: saiba quem é {#first-know-who-it-is}

A **autenticação** responde "quem é você?". Não a construa por conta própria. Uma empresa costuma ter um provedor de
identidade, um serviço que conhece a equipe, e a aplicação web manda as pessoas para lá fazer login. O padrão comum para
isso é o [OpenID Connect](https://openid.net/developers/how-connect-works/), e o
[ASP.NET Core o oferece](https://learn.microsoft.com/aspnet/core/security/authentication/).

A **autorização** responde "você pode fazer isto?". Ler pedidos e decidi-los são direitos diferentes.

::: warning Não foi construído
Este esboço não está no repositório. Ele mostra só as partes que mudam.
:::

```csharp
builder.Services.AddAuthorizationBuilder()
    .AddPolicy("decide", policy => policy.RequireRole("underwriter"));

// ...

api.MapPost("/{id:guid}/decision", async (Guid id, DecisionRequest request,
    ClaimsPrincipal user, /* ... */) =>
{
    // The name comes from the sign-in. DecisionRequest has no Underwriter field any more.
    var result = ManualDecision.Decide(store.Get(id), outcome, user.Identity?.Name,
        request.Reason, DateTimeOffset.UtcNow);
    // ...
}).RequireAuthorization("decide");

app.MapHub<UnderwritingHub>("/underwritingHub").RequireAuthorization();
```

A mudança mais importante é a menor: o nome já não vem da requisição. Um campo que o navegador envia é uma alegação, não
um fato. A regra em `ManualDecision` fica como está, já que ela recebe o nome como parâmetro.

Não esqueça a última linha. As [atualizações ao vivo](/pt-BR/concepts/real-time) mandam pedidos inteiros, com o documento
de identidade, para todos os navegadores conectados. Proteger a API e deixar o hub aberto não protegeria nada. Os dois
endpoints `GET` também precisam de `RequireAuthorization()`.

::: details Mais fundo: nomes mudam, ids não
`Responsible` é um nome. As pessoas se casam e mudam de nome, e duas pessoas podem ter o mesmo. Um sistema de verdade
guarda o id estável do provedor de identidade ao lado do nome. Isso é um campo novo em `LoanApproved` e `LoanDenied`, e os
eventos antigos não o terão. [Mudar eventos](/pt-BR/beyond/changing-events) explica como acrescentar um.

Um login com cookies também traz um tipo novo de ataque, em que outro site faz o seu navegador enviar uma requisição com o
seu cookie. O ASP.NET Core tem
[proteção contra isso](https://learn.microsoft.com/aspnet/core/security/anti-request-forgery). Hoje não há cookie para
abusar.
:::

## Depois: regras para quem está dentro {#then-rules-for-the-people-inside}

Muitas perdas em bancos são causadas por pessoas que têm permissão para estar lá. Algumas regras são fáceis de acrescentar
quando o sistema sabe quem é quem:

- Ninguém decide o próprio pedido, nem um que enviou em nome de um cliente.
- Acima de certo valor, dois analistas diferentes precisam concordar.
- Cada analista tem um limite.

As três pertencem a `ManualDecision`, onde podem ser [testadas sem um servidor](/pt-BR/concepts/business-rules).

## O banco de dados {#the-database}

O KurrentDB é seguro por padrão. O exemplo desliga isso com uma configuração, `KURRENTDB_INSECURE`, para que você não
precise de certificados para experimentar. Com ela, ele não criptografa a conexão nem pergunta quem está chamando.

Num servidor, o [`.kedgr/compose/kurrentdb.yml`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/.kedgr/compose/kurrentdb.yml) usa a mesma configuração, mas não publica nenhuma
porta. Só contêineres na mesma rede privada alcançam o banco de dados. Isso é uma parede só. Se alguém entra em qualquer
contêiner atrás dela, está tudo aberto.

O que fazer:

1. Remova a configuração insegura e dê um certificado ao KurrentDB, para que as conexões sejam criptografadas e exijam uma
   senha.
2. Mude as senhas padrão dos usuários `admin` e `ops`.
3. Dê a cada programa o seu próprio usuário, só com os direitos de que ele precisa, pelas
   [listas de controle de acesso](https://docs.kurrent.io/server/v26.1/security/user-authorization.html) do KurrentDB.
4. Mantenha as senhas fora do repositório e fora dos arquivos de configuração.

::: details Mais fundo: o que os direitos de acesso não conseguem num stream compartilhado
Os direitos no KurrentDB valem para um stream, não para um tipo de evento. Todos os programas acrescentam aos mesmos
streams `loanRequest-<id>`. Então o Credit Check precisa do direito de gravar ali, e com ele também poderia gravar um
`LoanApproved`. Nada no banco de dados consegue dizer "este usuário só pode acrescentar `CreditChecked`".

Se isso importa, dê a cada serviço os seus próprios streams, ou ponha na frente do event store um serviço que confere cada
gravação. É mais um motivo pelo qual compartilhar um event store é uma escolha para programas que
[confiam uns nos outros](/pt-BR/beyond/message-brokers).

Além disso, os workers leem streams `$et-`. Nomes que começam com `$` pertencem ao sistema, e por padrão só
administradores podem lê-los. O usuário de um worker precisa desse direito explicitamente.
:::

## Buracos menores {#smaller-holes}

- **Nenhum limite de texto.** Nome e motivo podem ter o tamanho que o servidor aceitar. Acrescente um tamanho máximo à
  regra.
- **Nenhum limite de requisições.** **Simulate application** pode ser chamado em laço, e cada evento fica para sempre. Um
  sistema de verdade não tem esse botão. Para outros endpoints, o ASP.NET Core tem
  [limite de requisições](https://learn.microsoft.com/aspnet/core/performance/rate-limit).
- **Dados pessoais em muitos lugares.** O documento de identidade está em dois eventos, na memória da aplicação web e em
  cada navegador aberto. [Dados pessoais num log de eventos](/pt-BR/beyond/personal-data) tem a lista completa.

## O que os eventos oferecem a você {#what-the-events-give-you}

Há uma boa notícia. Um banco precisa de uma **trilha de auditoria**, um registro de quem fez o quê e quando, e aqui ela
não é um extra: os eventos são o registro. Cada decisão é guardada com um nome, um motivo e uma hora, e passos posteriores
não conseguem sobrescrevê-la. O que falta é só a prova de que o nome é verdadeiro. É por isso que o login vem primeiro.

## O que este projeto acrescentaria primeiro {#what-this-project-would-add-first}

1. Login para a aplicação web e o hub, com o nome do analista tirado dele.
2. Um direito separado para decidir.
3. KurrentDB com criptografia e um usuário por programa.
4. A regra de que ninguém decide o próprio pedido.

## Saiba mais {#learn-more}

- Microsoft, [ASP.NET Core security topics](https://learn.microsoft.com/aspnet/core/security/)
- Microsoft, [Authentication and authorization in SignalR](https://learn.microsoft.com/aspnet/core/signalr/authn-and-authz)
- KurrentDB, [Security options](https://docs.kurrent.io/server/v26.1/security/security-options.html)
- OWASP, [Top 10 web application risks](https://owasp.org/www-project-top-ten/)
