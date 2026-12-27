# Aplicação web Underwriting

::: tip Em resumo
O Underwriting é o único programa com uma tela. Ele lê do KurrentDB os eventos de todos os pedidos, mantém na memória uma
lista de todos eles, mostra essa lista no navegador e envia cada mudança às páginas abertas. Também recebe a decisão do
analista de crédito e a grava como evento. Esta página é o mapa do programa. As quatro seguintes percorrem as partes.
:::

## O quadro na parede {#the-board-on-the-wall}

A verdade está no arquivo do banco, mas ninguém quer abrir cem pastas para descobrir quem está esperando. Por isso há um
quadro na parede. Uma pessoa lê cada folha nova que entra no arquivo e atualiza o quadro: nome, valor, score, situação.
Todos os outros olham o quadro.

O quadro pode estar errado por um instante, quando uma folha já está no arquivo e a pessoa ainda não a leu. Também pode
ser apagado sem querer, e isso não é um desastre. A pessoa percorre o arquivo desde a primeira folha e escreve o quadro de
novo.

Um analista que decide sobre um pedido não escreve no quadro. Ele põe uma folha nova na pasta, e o quadro acompanha.

## As partes {#the-parts}

```mermaid
flowchart TB
  DB[("KurrentDB<br/>todos os eventos")]
  Service["UnderwritingService<br/>lê cada evento"]
  Store["LoanApplicationStore<br/>a lista, na memória"]
  Hub["UnderwritingHub<br/>envia as mudanças"]
  API["/api/applications<br/>listar, decidir, simular"]
  Browser["Navegador<br/>Applications e How it works"]
  DB --> Service
  Service --> Store
  Service --> Hub
  Store --> API
  Hub --> Browser
  API <--> Browser
  API -->|"acrescenta eventos"| DB
```

| Parte | O que ela faz | Explicada em |
|---|---|---|
| `UnderwritingService` | Um serviço em segundo plano que lê os eventos de todos os pedidos | [A lista por trás da página](/pt-BR/services/underwriting/read-model) |
| `LoanApplicationStore` | O [modelo de leitura](/pt-BR/concepts/read-models): uma entrada por pedido, na memória | [A lista por trás da página](/pt-BR/services/underwriting/read-model) |
| `ApplicationEndpoints` | A [API HTTP](/pt-BR/reference/http-api): lista, um pedido, decidir, simular | [Decisões manuais](/pt-BR/services/underwriting/manual-decision) |
| `UnderwritingHub` | O hub do [SignalR](/pt-BR/concepts/real-time) a que as páginas abertas ficam conectadas | [A página Applications](/pt-BR/services/underwriting/applications-page) |
| Duas Razor Pages | O HTML de **Applications** e **How it works** | [A página How it works](/pt-BR/services/underwriting/flow-page) |

Leituras e gravações seguem caminhos diferentes. Uma leitura nunca toca no KurrentDB: a API responde da memória. Uma
gravação nunca toca na lista: ela acrescenta um evento, e a lista muda quando esse evento volta pelo `UnderwritingService`.
Isso torna o programa fácil de entender, porque só um lugar muda a lista. O custo é um pequeno atraso entre "decidido" e
"visível", que a página [Consistência eventual](/pt-BR/concepts/consistency) explica.

## Como ela inicia {#how-it-starts}

A primeira metade do [`Program.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Program.cs) registra as partes:

```csharp
builder.AddServiceDefaults();

builder.AddKurrentDBClient("eventstore");

builder.Services.AddHostedService<UnderwritingService>();
builder.Services.AddSingleton<LoanApplicationStore>();

builder.Services.AddRazorPages();
builder.Services.ConfigureHttpJsonOptions(o =>
    o.SerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddSignalR().AddJsonProtocol(o =>
    o.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
```

- **Os service defaults e o cliente do KurrentDB** são os mesmos dos outros programas.
- **`AddSingleton`** quer dizer que existe um único `LoanApplicationStore` no programa inteiro. O serviço em segundo plano
  que o preenche e os endpoints que o leem recebem o mesmo objeto.
- **`JsonStringEnumConverter`** faz um [enum](https://learn.microsoft.com/dotnet/csharp/language-reference/builtin-types/enum)
  aparecer pelo nome no JSON, então o navegador recebe `"status": "Approved"` e não `"status": 3`. Ele é adicionado duas
  vezes, porque a API e o SignalR têm cada um a sua configuração de JSON. Os eventos no KurrentDB não usam nenhuma das
  duas, e ali um enum é guardado como número. [Eventos e streams](/pt-BR/reference/events) mostra as duas formas lado a
  lado.

O servidor web começa a responder na hora. Ele não espera o `UnderwritingService` ler todos os eventos. Nesse curto
intervalo, a página abre e a API segura a resposta até a lista ficar completa, por até 10 segundos.

## Por onde passa uma requisição {#what-a-request-passes-through}

A segunda metade do `Program.cs` monta o
[pipeline de requisições](https://learn.microsoft.com/aspnet/core/fundamentals/middleware/), a cadeia de passos por que
toda requisição HTTP passa, nesta ordem:

```csharp
if (!app.Environment.IsDevelopment())
{
    app.UseExceptionHandler("/Error");
    // ...
    app.UseHsts();
}

app.UseHttpsRedirection();
app.UseStaticFiles();

app.UseRouting();

app.UseAuthorization();

app.MapDefaultEndpoints();
app.MapRazorPages();
app.MapHub<UnderwritingHub>("/underwritingHub");
app.MapApplicationEndpoints();
```

1. **Página de erro.** Fora do ambiente Development, uma exceção que ninguém capturou termina na página `/Error`, que
   mostra um id da requisição e nenhum detalhe. Em Development, o ASP.NET Core mostra a página dele, com a exceção.
2. **HSTS e o redirecionamento para HTTPS.** Fora do ambiente Development, o
   [HSTS](https://developer.mozilla.org/docs/Web/HTTP/Reference/Headers/Strict-Transport-Security) diz aos navegadores
   para usarem HTTPS daqui em diante. Em todos os ambientes, o redirecionamento responde a uma requisição HTTP
   simples com `307` e o endereço HTTPS. Se o programa não conhece uma porta HTTPS, como no contêiner dele, registra um
   aviso uma vez e deixa a requisição passar.
3. **Arquivos estáticos.** Os scripts, a folha de estilo e o ícone são servidos de [`wwwroot`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/wwwroot) e não
   seguem adiante.
4. **Roteamento e autorização.** `UseAuthorization` está ali, mas nenhuma página ou endpoint exige um usuário
   autenticado. Quem alcança o endereço pode ver todos os pedidos e decidir sobre eles.
   [Segurança num sistema de verdade](/pt-BR/beyond/security) parte daí.
5. **Os endpoints.** Health checks, as duas páginas, o hub e a API.

## Duas páginas com quase nada dentro {#two-pages-with-almost-nothing-in-them}

As páginas são [Razor Pages](https://learn.microsoft.com/aspnet/core/razor-pages/), arquivos HTML que o servidor pode
preencher. Aqui o servidor preenche muito pouco. `Index.cshtml` e `Flow.cshtml` são molduras vazias, com títulos, botões e
lugares para os dados. Scripts no navegador buscam os dados e os desenham. Não há etapa de build para o front end, nem
npm, nem framework. Os scripts são
[módulos JavaScript](https://developer.mozilla.org/docs/Web/JavaScript/Guide/Modules) que o navegador carrega como estão.

[`_Layout.cshtml`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Pages/Shared/_Layout.cshtml) é a moldura em volta das duas. Ele contém o nome, os dois links, o
indicador de conexão no canto superior direito e o script `hub.js`, que abre a conexão ao vivo.

::: details Por que um dos scripts não tem versão no endereço
O layout acrescenta uma versão ao endereço da folha de estilo, como `site.css?v=...`. Quando o arquivo muda, o endereço
também muda, e o navegador não tem como usar uma cópia antiga. Os scripts das páginas também recebem uma versão.

O `hub.js` não recebe, de propósito. Os scripts das páginas o importam como `./hub.js`. Para um navegador, `hub.js` e
`hub.js?v=abc` são dois módulos diferentes. Ele carregaria o arquivo duas vezes, e cada cópia abriria a sua própria conexão
com o hub.
:::

## O que acontece nos casos extremos {#what-happens-at-the-edges}

**O programa reinicia.** A lista some, e o programa lê todos os eventos de novo, desde o primeiro. Nenhum dado se perde,
porque a lista nunca teve nada que não esteja no KurrentDB. As abas abertas no navegador se reconectam sozinhas e buscam a
lista de novo.

**O KurrentDB para.** A lista continua na memória, então a página continua a mostrá-la. Novas decisões e **Simulate
application** falham, porque precisam gravar um evento. O `UnderwritingService` continua tentando se conectar, com dois
segundos entre as tentativas, e retoma de onde estava.

**Você roda duas cópias.** Cada cópia tem a sua lista e as suas conexões com navegadores. Cada uma lê todos os eventos por
conta própria, então as duas listas acabam iguais, mas podem diferir por um instante. As
[recomendações do SignalR para vários servidores](https://learn.microsoft.com/aspnet/core/signalr/scale) também valem
aqui. [Mais carga](/pt-BR/beyond/scaling) entra nesse assunto.

**A lista fica longa.** Todo pedido que o banco já teve fica na memória, e a página busca todos eles. Não há paginação nem
arquivo morto. Um exemplo pode viver com isso. Um banco com anos de pedidos, não, e aí um
[modelo de leitura guardado](/pt-BR/concepts/read-models) é o próximo passo.

<div class="deeper">

**Para ir mais fundo:** [A lista por trás da página](/pt-BR/services/underwriting/read-model) começa no event store e
acompanha um evento até ele estar na lista.

</div>
