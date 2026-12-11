import { TrackBooking } from "@/components/client/account";
import { infoRoute } from "@/components/info-route";
import { IntlScope } from "@/components/intl-scope";
import { Band, Panel } from "@/components/sections";
import { get } from "@/lib/api";
import { tx } from "@/lib/format";
import type { Doctor } from "@/lib/types";

export const revalidate = 60;

/** Signed-in tool: the sign-in code proves the mobile; the API only returns this family's records. */
const r = infoRoute({
  key: "hospital.track",
  path: "/track-booking",
  group: "dailyUse",
  extra: async (_p, locale) => {
    const doctors = (await get<{ items: Doctor[] }>("/v1/public/doctors", { tags: ["doctors"] })).items.map((d) => ({ id: d.id, name: tx(d, "name", locale) }));
    return (
      <Band>
        <Panel>
          <IntlScope ns={["signin","track"]}>
            <TrackBooking doctors={doctors} />
          </IntlScope>
        </Panel>
      </Band>
    );
  },
});
export const generateMetadata = r.generateMetadata;
export default r.Page;
