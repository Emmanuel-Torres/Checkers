import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { LanguageProvider } from "../../../i18n/LanguageProvider";
import PlayerIndicatorComponent from "./PlayerIndicatorComponent";

it.each([true, false])("marks the checker for animation only during an active turn (local=%s)", local => {
    const render = (active: boolean, reconnecting = false) => renderToStaticMarkup(
        <LanguageProvider>
            <PlayerIndicatorComponent name="Bob" local={local} host={local}
                active={active} reconnecting={reconnecting} />
        </LanguageProvider>);

    expect(render(true)).toContain('data-active="true"');
    expect(render(false)).toContain('data-active="false"');
    expect(render(true, true)).toContain('data-active="false"');
});
