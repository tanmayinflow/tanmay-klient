import React from "react";

// Keep the input mounted when a mobile editor blurs or its toolbar closes.
export const filePickerInputStyle = {
  position: "absolute", width: 1, height: 1, padding: 0, border: 0,
  overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap",
};

export function FilePickerLabel({ inputId, children, ...props }) {
  return (
    <label {...props} htmlFor={inputId} role="button" tabIndex={0}
      onMouseDown={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          event.currentTarget.control?.click();
        }
      }}>
      {children}
    </label>
  );
}
