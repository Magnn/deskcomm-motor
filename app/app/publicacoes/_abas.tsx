"use client";
/** As duas metades do calendário de posts: o que vai sair e o que o que já saiu rendeu. */
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useT } from "@/hooks/i18n/useT";

import { CalendarioDePosts } from "./_client";
import { NumerosDosPosts } from "./_numeros";

export function AbasDosPosts() {
  const t = useT();
  return (
    <Tabs defaultValue="calendario">
      <TabsList className="mx-4 mt-4 sm:mx-6">
        <TabsTrigger value="calendario">{t("Calendário")}</TabsTrigger>
        <TabsTrigger value="numeros" data-testid="aba-numeros">
          {t("Números")}
        </TabsTrigger>
      </TabsList>
      <TabsContent value="calendario">
        <CalendarioDePosts />
      </TabsContent>
      <TabsContent value="numeros">
        <NumerosDosPosts />
      </TabsContent>
    </Tabs>
  );
}
