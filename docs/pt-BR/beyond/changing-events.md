# Mudar eventos

::: tip Em resumo
O código muda o tempo todo, mas os eventos guardados ficam como foram escritos. O código novo precisa ler os eventos
antigos enquanto eles existirem. Acrescentar um campo é fácil, renomear um campo perde dados sem dar erro, e renomear a
classe de um evento torna ilegíveis todos os eventos antigos. Na sua máquina você pode
[apagar os dados](/pt-BR/operations/reset). Um banco de verdade não pode.
:::

## Formulários antigos na pasta {#old-forms-in-the-folder}

O banco imprime uma versão nova do formulário de empréstimo. Ela tem um campo para a moeda que o antigo não tinha. As
pastas do ano passado ainda têm o formulário antigo, e ninguém vai preencher o campo novo por elas. Então todo mundo que
lê as pastas precisa conhecer os dois formulários: "se não há campo de moeda, eram dólares australianos".

O banco também poderia renomear um campo, de "Score de crédito" para "Score de risco". Aí quem foi orientado a procurar
"Score de risco" não encontra nada numa pasta antiga, e pode achar que o campo ficou em branco.

Os eventos guardados se comportam do mesmo jeito. A versão do formulário que foi escrita é a versão que você recebe.

## O que é guardado {#what-is-stored}

Cada evento é salvo como dois pedaços de [JSON](https://www.json.org/), um formato de texto para dados. Um é o próprio
evento. O outro guarda os **metadados**, dados sobre o evento. O exemplo põe uma coisa ali, o nome completo da classe
.NET:

```csharp
return new EventData(
    Uuid.NewUuid(),
    @event.GetType().Name,
    data: Encoding.UTF8.GetBytes(JsonSerializer.Serialize(@event, @event.GetType())),
    metadata: Encoding.UTF8.GetBytes(JsonSerializer.Serialize(new Dictionary<string, string>
        {
            { "EventClrTypeName", @event.GetType().AssemblyQualifiedName! }
        }))
);
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/EventStoreExtensions.cs)

Então o nome da classe é guardado duas vezes: o nome curto como tipo do evento, como `CreditChecked`, e o nome completo,
com o namespace e o assembly, em `EventClrTypeName`. A leitura faz o caminho inverso. Ela procura a classe pelo nome
completo e a preenche com o JSON. Se algo falha, ela lança uma exceção. O worker então
[estaciona](/pt-BR/operations/parked-events) o evento, com a mensagem da exceção como motivo. A aplicação web registra um
erro no log e pula o evento.

## O que cada mudança faz com os eventos antigos {#what-each-change-does-to-old-events}

| Mudança | O que acontece com um evento antigo | Veredito |
|---|---|---|
| Acrescentar um campo | O campo novo é `null` ou `0` | Tudo bem, se o código espera isso |
| Remover um campo | O valor a mais no JSON é ignorado | Tudo bem |
| Renomear um campo | O valor antigo é ignorado, o campo novo é `null` ou `0` | Dado perdido, sem erro |
| Mudar o tipo de um campo | A leitura falha quando o valor antigo não cabe | Ilegível |
| Renomear ou mover a classe | A classe não é encontrada | Ilegível |
| Reordenar `DecisionType` | O mesmo número significa outro valor | Errado, sem erro |

As mudanças silenciosas são as mais perigosas. Se alguém renomeia `Score` para `CreditScore`, todo `CreditChecked` antigo
é lido como um score `0`. Depois de um reinício, a aplicação web mostra 0 para todos os pedidos antigos, e nada no log
diz por quê.

A última linha vem de como o .NET grava um enum, uma lista fixa de valores com nome. Sem outra configuração, o JSON
recebe o número: `0` para `Automatic`, `1` para `Manual`. A aplicação web transforma os enums em palavras para o
navegador, mas os eventos são guardados com a configuração padrão.

::: details Mais fundo: faça um campo ausente virar erro
O leitor de JSON do .NET trata os parâmetros do construtor de um record como opcionais. Você pode ligar
[`RespectRequiredConstructorParameters`](https://learn.microsoft.com/dotnet/standard/serialization/system-text-json/required-properties),
e então um valor ausente falha, a menos que o parâmetro tenha um valor padrão. Um campo renomeado passa a falhar de
forma visível no primeiro evento antigo, em vez de virar `0`. O preço é que todo campo que você acrescentar depois
precisa de um valor padrão.
:::

## Acrescente um campo {#add-a-field}

Digamos que os empréstimos agora possam ser em várias moedas. Dê ao campo novo um tipo que possa ficar vazio, e ponha-o
por último:

```csharp
public sealed record LoanRequested(Guid Id, LoanRequested.CustomerInformation Customer,
    decimal LoanAmount, DateTimeOffset Timestamp, string? Currency = null) : IEvent
{
    // ...
}
```

Isto é um exemplo, não é código do repositório. Depois decida num lugar só o que um valor vazio significa, como
`e.Currency ?? "AUD"` na projeção, o código que transforma eventos na lista da página. Não adivinhe quando não souber.
"Desconhecido" é um valor honesto.

## Renomeie um campo ou uma classe {#rename-a-field-or-a-class}

Para um campo, mantenha o nome guardado e renomeie só a propriedade em C#. O atributo
[`[property: JsonPropertyName("Score")]`](https://learn.microsoft.com/dotnet/standard/serialization/system-text-json/customize-properties)
faz isso.

Uma classe é mais difícil neste exemplo, porque o nome completo dela está em cada evento guardado. Mover
`LoanApplication.EventSourcing.Shared.Events` para outro namespace tornaria ilegível o histórico inteiro. O nome curto
também importa: o KurrentDB monta os streams `$et-LoanRequested` e `$et-CreditChecked` a partir dele, e os dois workers
leem esses streams. Se os eventos novos se chamarem `CreditScored`, eles vão para `$et-CreditScored`, e o Decision Engine
nunca fica sabendo deles.

A saída habitual é uma lista que liga um nome guardado a uma classe:

::: warning Não foi construído
Este esboço não está no repositório. Ele lê pelo nome curto do tipo, então as classes podem ser movidas e renomeadas à
vontade.
:::

```csharp
private static readonly Dictionary<string, Type> EventTypes = new()
{
    ["LoanRequested"] = typeof(LoanRequested),
    ["CreditChecked"] = typeof(CreditChecked),
    ["ManualApprovalRequired"] = typeof(ReferredToUnderwriter), // the class was renamed
    ["LoanApproved"] = typeof(LoanApproved),
    ["LoanDenied"] = typeof(LoanDenied)
};
```

`Serialize` usaria a mesma lista no sentido contrário. O nome curto já é guardado com cada evento, então os eventos
antigos funcionariam sem mudança.

## Quando o significado muda {#when-the-meaning-changes}

Às vezes um campo novo não basta. Suponha que o score passe de 1 a 9 para uma escala de 0 a 1000. Um `CreditChecked` com
score 8 agora parece péssimo.

- **Upcasting** converte a forma antiga durante a leitura. Uma função pequena recebe um evento antigo e devolve o novo;
  por exemplo, 8 vira 890. O resto do código só conhece a forma nova. O evento guardado fica como estava.
- **Um tipo de evento novo**, como `CreditCheckedV2`, mantém as duas formas separadas. Cada leitor precisa tratar as duas
  enquanto existirem eventos antigos. Neste exemplo, um tipo novo também precisa de uma assinatura nova no Decision
  Engine.

O upcasting serve para uma mudança de forma. Um tipo novo serve para uma mudança de significado.

O que você não faz é editar os eventos antigos. O KurrentDB não deixa um programa mudar um evento guardado, e o histórico
deixaria de dizer o que era verdade na época. Se um evento está errado, acrescente outro que o corrija.

## Um tipo novo de evento {#a-new-kind-of-event}

Acrescentar um tipo de evento não mexe nos eventos antigos, mas pode confundir programas antigos. Se um programa novo
grava `MoreInformationRequested` enquanto uma aplicação web antiga ainda está rodando, a antiga não encontra a classe e
pula o evento. Ela então mostra o pedido sem ele. Ela também fica com o número de versão antigo, então toda decisão sobre
aquele pedido é recusada com `409`, "alguém mudou isto", até a aplicação web ser atualizada e reiniciada.

Então mude primeiro os leitores e depois quem grava. [Acrescente um evento novo](/pt-BR/contributing/add-an-event) passa
por cada arquivo exatamente para este exemplo.

## O que este projeto acrescentaria primeiro {#what-this-project-would-add-first}

1. A lista do nome guardado para a classe, para que as classes possam mudar de lugar.
2. Um teste para cada evento com JSON copiado de um evento guardado de verdade. Ele falha assim que uma mudança quebra a
   forma antiga.
3. Enums guardados como palavras, antes que haja um histórico que valha a pena manter.
4. Uma linha no log quando a aplicação web lê um evento para o qual não tem regra. Hoje ela fica em silêncio.

## Saiba mais {#learn-more}

- Greg Young, [Versioning in an Event Sourced System](https://leanpub.com/esversioning), um livro que você pode ler online
- Microsoft, [How to customize property names with System.Text.Json](https://learn.microsoft.com/dotnet/standard/serialization/system-text-json/customize-properties)
- NCafe, [Mudar eventos e mensagens](https://fredimachado.github.io/NCafe/pt-BR/beyond/changing-events),
  o mesmo assunto com mensagens entre serviços
