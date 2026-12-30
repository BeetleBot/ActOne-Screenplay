import React, { createContext, useContext, useState, useRef, useEffect } from "react";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogActions from "@mui/material/DialogActions";
import Button from "@mui/material/Button";
import TextField from "@mui/material/TextField";

const dialogPaper = {
  sx: {
    m: 2,
    width: "calc(100% - 32px)",
    maxWidth: 440,
    maxHeight: "calc(100% - 32px)",
  },
};

export interface ButtonOption {
  value: string;
  label: string;
  variant?: "text" | "outlined" | "contained";
  color?: "inherit" | "primary" | "secondary" | "success" | "error" | "info" | "warning";
}

export interface ConfirmOptions {
  title: string;
  message: string;
  buttons: ButtonOption[];
}

export interface PromptOptions {
  title: string;
  message: string;
  defaultValue?: string;
  placeholder?: string;
}

interface CustomModalContextProps {
  confirm: (options: ConfirmOptions) => Promise<string>;
  prompt: (options: PromptOptions) => Promise<string | null>;
}

const CustomModalContext = createContext<CustomModalContextProps | undefined>(undefined);

export const useCustomModal = () => {
  const context = useContext(CustomModalContext);
  if (!context) throw new Error("useCustomModal must be used within a CustomModalProvider");
  return context;
};

export const CustomModalProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Confirm state
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmOpts, setConfirmOpts] = useState<ConfirmOptions | null>(null);
  const confirmResolveRef = useRef<((value: string) => void) | null>(null);

  // Prompt state
  const [promptOpen, setPromptOpen] = useState(false);
  const [promptOpts, setPromptOpts] = useState<PromptOptions | null>(null);
  const [promptValue, setPromptValue] = useState("");
  const promptResolveRef = useRef<((value: string | null) => void) | null>(null);
  const promptInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (promptOpen) {
      const timer = setTimeout(() => {
        if (promptInputRef.current) {
          promptInputRef.current.focus();
          promptInputRef.current.select();
        }
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [promptOpen]);

  const confirm = (options: ConfirmOptions): Promise<string> => {
    return new Promise((resolve) => {
      setConfirmOpts(options);
      setConfirmOpen(true);
      confirmResolveRef.current = resolve;
    });
  };

  const prompt = (options: PromptOptions): Promise<string | null> => {
    return new Promise((resolve) => {
      setPromptOpts(options);
      setPromptValue(options.defaultValue || "");
      setPromptOpen(true);
      promptResolveRef.current = resolve;
    });
  };

  const handleConfirmClose = (value: string) => {
    setConfirmOpen(false);
    if (confirmResolveRef.current) {
      confirmResolveRef.current(value);
      confirmResolveRef.current = null;
    }
  };

  const handlePromptSubmit = () => {
    setPromptOpen(false);
    if (promptResolveRef.current) {
      promptResolveRef.current(promptValue);
      promptResolveRef.current = null;
    }
  };

  const handlePromptCancel = () => {
    setPromptOpen(false);
    if (promptResolveRef.current) {
      promptResolveRef.current(null);
      promptResolveRef.current = null;
    }
  };

  return (
    <CustomModalContext.Provider value={{ confirm, prompt }}>
      {children}

      {/* Confirm Dialog */}
      <Dialog
        open={confirmOpen}
        onClose={() => handleConfirmClose("cancel")}
        fullWidth
        maxWidth={false}
        slotProps={{ paper: dialogPaper }}
      >
        <DialogTitle>
          {confirmOpts?.title}
        </DialogTitle>
        <DialogContent dividers>
          <DialogContentText>
            {confirmOpts?.message}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          {confirmOpts?.buttons.map((btn) => (
            <Button
              key={btn.value}
              onClick={() => handleConfirmClose(btn.value)}
              variant={btn.variant || "outlined"}
              color={btn.color || "primary"}
              size="small"
            >
              {btn.label}
            </Button>
          ))}
        </DialogActions>
      </Dialog>

      {/* Prompt Dialog */}
      <Dialog
        open={promptOpen}
        onClose={handlePromptCancel}
        fullWidth
        maxWidth={false}
        slotProps={{ paper: dialogPaper }}
      >
        <DialogTitle>
          {promptOpts?.title}
        </DialogTitle>
        <DialogContent dividers>
          {promptOpts?.message && (
            <DialogContentText sx={{ mb: 1.5 }}>
              {promptOpts?.message}
            </DialogContentText>
          )}
          <TextField
            inputRef={promptInputRef}
            autoFocus
            margin="dense"
            fullWidth
            size="small"
            variant="outlined"
            placeholder={promptOpts?.placeholder}
            value={promptValue}
            onChange={(e) => setPromptValue(e.target.value)}
            onFocus={(e) => {
              e.target.select();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handlePromptSubmit();
              } else if (e.key === "Escape") {
                e.preventDefault();
                handlePromptCancel();
              }
            }}
            slotProps={{
              input: {
                sx: {
                  borderRadius: '0px',
                  fontSize: "0.85rem",
                },
              },
            }}
          />
        </DialogContent>
        <DialogActions>
          <Button
            onClick={handlePromptCancel}
            variant="text"
            color="inherit"
            size="small"
            sx={{ color: "text.secondary" }}
          >
            Cancel
          </Button>
          <Button
            onClick={handlePromptSubmit}
            variant="contained"
            color="primary"
            size="small"
          >
            OK
          </Button>
        </DialogActions>
      </Dialog>
    </CustomModalContext.Provider>
  );
};
